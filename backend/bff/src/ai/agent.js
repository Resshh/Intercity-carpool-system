// RideSync trip assistant: a Gemini agent that calls our own APIs as tools.
// The model never invents rides/prices — it only reports tool results. Booking or requesting a
// detour runs only after the user explicitly confirms in their latest message.
import { ObjectId } from 'mongodb';
import { mongo } from '../db.js';
import { generate } from './gemini.js';
import { towns } from '../routing.js';
import { searchRides } from '../search.js';
import { findConnections } from './connections.js';
import { bookSeat, quoteBooking } from '../booking-ops.js';
import { loadRide } from '../rides-store.js';
import { razorpayEnabled } from '../razorpay.js';
import { geocode } from './geocode.js';
import { detourQuote, requestDetour } from './detour.js';
import { m } from '../metrics.js';
import { log } from '../logger.js';
import { HttpError } from '../http.js';

const CONFIRM = /\b(yes|yeah|yep|confirm|book it|go ahead|ok|okay|sure|do it|please book)\b/i;
const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });

const tools = [
  { name: 'search_rides', description: 'Direct rides between two towns. Use town names from the known list.', parametersJsonSchema: { type: 'object', properties: { from: str('pickup town'), to: str('drop town'), date: str('YYYY-MM-DD, optional'), seats: int('seats needed, default 1') }, required: ['from', 'to'] } },
  { name: 'find_connecting_rides', description: 'Two-car journeys with a transfer town, for when no direct ride fits.', parametersJsonSchema: { type: 'object', properties: { from: str('start town'), to: str('final town'), date: str('YYYY-MM-DD, optional'), seats: int('seats, default 1') }, required: ['from', 'to'] } },
  { name: 'book_seat', description: 'Get this booking ready. When payment is required it is NOT booked yet: the app shows a pay button. ONLY after the user explicitly confirmed this exact booking.', parametersJsonSchema: { type: 'object', properties: { ride_id: int('ride id'), pickup: str('pickup stop name'), drop: str('drop stop name'), seats: int('seats, default 1') }, required: ['ride_id', 'pickup', 'drop'] } },
  { name: 'get_detour_quote', description: "Price and delay for the driver to pick the user up at a place that is off the ride's route.", parametersJsonSchema: { type: 'object', properties: { ride_id: int('ride id'), pickup_place: str('place name, e.g. "Pandalam" or a village'), drop_stop: str("one of the ride's stops") }, required: ['ride_id', 'pickup_place', 'drop_stop'] } },
  { name: 'request_detour', description: 'Send the detour request to the driver and passengers. ONLY after the user confirmed the quoted price.', parametersJsonSchema: { type: 'object', properties: { ride_id: int('ride id'), pickup_place: str('place name'), drop_stop: str('drop stop'), seats: int('seats, default 1') }, required: ['ride_id', 'pickup_place', 'drop_stop'] } },
];

// Tool results carry UTC ISO timestamps (the app needs them). The model gets India-time strings
// instead, so it never has to convert time zones itself.
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ist = (iso) =>
  `${new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })} IST`;
export const forModel = (out) => JSON.parse(JSON.stringify(out, (_k, v) => (typeof v === 'string' && ISO.test(v) ? ist(v) : v)));

/** The chat shows plain text, so drop markdown emphasis and headings the model sometimes adds. */
const plain = (t) => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,6}\s+/gm, '').trim();

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

function systemPrompt(user) {
  return `You are the RideSync trip assistant ("Share the Ride. Split the Cost."), an intercity carpool app in India.
Today is ${istToday()} (India time). The user is ${user.name.split(' ')[0]}.
Known towns: ${towns.map((t) => t.name).join(', ')}.
Rules:
- Use tools for every fact. Never invent rides, times, prices, drivers or ids.
- If no direct ride fits, call find_connecting_rides and explain the two legs: times, wait at the transfer town, total cost.
- Before book_seat or request_detour, summarise exactly what will happen (ride, stops, seats, price) and ask "Shall I book it?". Only call it after the user says yes.
- If book_seat returns checkout, the seat is NOT booked and nothing is paid yet. Say the booking is ready and ask the user to tap "Review & pay" to pay with Razorpay. Never say it is booked, confirmed or held in escrow until the user has paid.
- If the user's pickup is not on any route, offer a detour: call get_detour_quote, explain extra km, minutes and rupees, ask to confirm.
- After request_detour: if driverAgent.autoAccepted is true, say the detour was accepted. Otherwise say the request was sent to the driver (and any passengers) to decide, and share the driver agent's recommendation and note. Never say the driver declined unless status is "rejected".
- Prices are fair shares of fuel + tolls; mention they drop if more people join.
- Times in tool results are already India time (IST); repeat them as given, e.g. "9:00 AM". Keep replies short, friendly, plain text (no markdown tables).`;
}

async function runTool(name, args, user, confirmed) {
  m.aiTools.inc({ tool: name });
  switch (name) {
    case 'search_rides': {
      const { value } = await searchRides({ from: args.from, to: args.to, date: args.date, seats: args.seats || 1 });
      return { rides: value.slice(0, 5) };
    }
    case 'find_connecting_rides':
      return { connections: await findConnections({ from: args.from, to: args.to, date: args.date, seats: args.seats || 1 }) };
    case 'book_seat': {
      if (!confirmed) return { error: 'Not confirmed. Ask the user to confirm this booking first.' };
      if (razorpayEnabled()) {
        // Never book unpaid: check the seat and price it, and let the app take the payment.
        const { p, d, fare } = await quoteBooking(await loadRide(args.ride_id), user, { pickup: args.pickup, drop: args.drop, seats: args.seats || 1 });
        return {
          checkout: { rideId: args.ride_id, pickup: p.name, drop: d.name, seats: args.seats || 1, fare },
          status: 'NOT BOOKED YET. The user must tap "Review & pay" below and pay with Razorpay; the seat is reserved only after payment.',
        };
      }
      const b = await bookSeat(user, args.ride_id, { pickup: args.pickup, drop: args.drop, seats: args.seats || 1 });
      return { booked: { bookingId: b.id, rideId: b.ride_id, pickup: b.pickup_stop, drop: b.drop_stop, seats: b.seats, fare: b.fare, payment: 'held in escrow until drop-off' } };
    }
    case 'get_detour_quote': {
      const place = await geocode(args.pickup_place);
      if (!place) return { error: `Could not find "${args.pickup_place}" on the map.` };
      const qt = await detourQuote(args.ride_id, place, args.drop_stop);
      // The full price on the new route, worked out like the payment, so the AI never adds numbers up itself.
      const newRide = { ...qt.ride, stops: qt.route.stops, distance_km: qt.route.distanceKm };
      const { fare } = await quoteBooking(newRide, user, { pickup: place.label, drop: qt.dropStop, seats: args.seats || 1 });
      return { quote: { pickup: place.label, extraKm: qt.extraKm, extraMinutes: qt.extraMinutes, extraFareRupees: qt.extraFare, totalToPayRupees: Math.round((fare + qt.extraFare) * 100) / 100, passengersToAsk: qt.affectedPassengers.length } };
    }
    case 'request_detour': {
      if (!confirmed) return { error: 'Not confirmed. Ask the user to confirm the detour price first.' };
      const place = await geocode(args.pickup_place);
      if (!place) return { error: `Could not find "${args.pickup_place}".` };
      return { detour: await requestDetour(user, args.ride_id, place, args.drop_stop, args.seats || 1) };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

/** One chat turn. Returns the reply plus structured results (ride cards, connections) for the UI. */
export async function chat(user, { conversationId, message }) {
  const col = mongo.collection('ai_conversations');
  let convo = conversationId && ObjectId.isValid(conversationId) ? await col.findOne({ _id: new ObjectId(conversationId), userId: user.id }) : null;
  if (!convo) convo = { userId: user.id, contents: [], createdAt: new Date() };
  const contents = [...convo.contents, { role: 'user', parts: [{ text: message }] }];
  const confirmed = CONFIRM.test(message);
  const results = [];

  let reply = '';
  for (let step = 0; step < 6; step++) {
    const res = await generate({ system: systemPrompt(user), contents, tools });
    const calls = res.functionCalls || [];
    const modelContent = res.candidates?.[0]?.content;
    if (modelContent) contents.push(modelContent);
    if (!calls.length) {
      reply = res.text || '';
      break;
    }
    const parts = [];
    for (const call of calls) {
      let out;
      try {
        out = await runTool(call.name, call.args || {}, user, confirmed);
      } catch (e) {
        out = { error: e instanceof HttpError || e.status ? e.message : 'Tool failed' };
        if (!(e instanceof HttpError)) log.warn({ tool: call.name, err: e.message }, 'AI tool error');
      }
      log.info({ tool: call.name, args: call.args, ok: !out.error }, 'AI tool call');
      results.push({ tool: call.name, args: call.args, ...out });
      parts.push({ functionResponse: { id: call.id, name: call.name, response: forModel(out) } });
    }
    contents.push({ role: 'user', parts });
  }

  const saved = contents.slice(-40); // keep conversations bounded
  if (convo._id) await col.updateOne({ _id: convo._id }, { $set: { contents: saved, updatedAt: new Date() } });
  else convo._id = (await col.insertOne({ ...convo, contents: saved })).insertedId;
  return { conversationId: String(convo._id), reply: plain(reply) || 'Sorry, I could not finish that. Please try again.', results };
}
