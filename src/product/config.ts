import { EveningStash1806Abi, EveningStash1806Address } from "../contracts";
import { chain } from "../lib/chain";
import { toHex } from "viem";
import type { Action, Field, Snapshot } from "./types";
import { amount, integer, text, walletAddress } from "./types";

export const address = EveningStash1806Address[chain.id];
export const abi = EveningStash1806Abi;
export const display = {
  "note": "The first three wallets take the seats. Share with people you trust. An incomplete week closes the circle and returns that week’s deposits. Earlier payouts stand.",
  "empty": "The first seat is open. Invite your ajo group with the share link.",
  "ledger": "Seat order",
  "actionTitle": "Your ajo seat",
  "metricLabels": [
    "Seats filled",
    "This week’s pot",
    "Week closes"
  ],
  "units": [
    "count",
    "gd",
    "date"
  ],
  "rowUnit": "gd",
  "states": [
    "Waiting for deposit",
    "Paid into this week"
  ],
  "mark": "◎"
};
export function actions(data: Snapshot, account: string): Action[] {
  const flags = data.metrics[3];
  const result: Action[] = [];
  if (flags & 1n) result.push({ button: "Take a seat", done: "Ajo seat reserved", method: "join" });
  if (flags & 2n) result.push({ button: "Pay 200 G$ into pot", done: "Weekly share paid", method: "putIn", spend: () => amount("200") });
  if (flags & 4n) result.push({ button: "Settle this week", done: "Week settled", method: "settle",
    detail: "A full pot goes to the next seat. If time has run out on an incomplete week, each depositor can reclaim their share." });
  if (flags & 8n) result.push({ button: "Reclaim this week’s share", done: "Share reclaimed", method: "reclaim" });
  return result;
}
