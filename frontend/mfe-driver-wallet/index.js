// MFE: Driver Wallet — owned by the Driver & Payments team.
// Driver verification form, escrow earnings, detour-agent preferences.
import Verify from './Verify';
import Wallet from './Wallet';

export const screens = {
  verify: { component: Verify, title: 'Driver verification' },
  wallet: { component: Wallet, title: 'Driver wallet', guard: 'verifiedDriver' },
};
