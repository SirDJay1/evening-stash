import { getAddress, isAddress, parseUnits, zeroAddress, type Address } from "viem";

export interface Entry {
  id: bigint;
  title: string;
  person: string;
  amount: bigint;
  state: number;
}

export interface Snapshot {
  metrics: readonly [bigint, bigint, bigint, bigint];
  rows: readonly Entry[];
}

export interface Field {
  key: string;
  label: string;
  kind: "amount" | "integer" | "text" | "address";
  example?: string;
  optional?: boolean;
}

type Values = Record<string, string>;

export interface Action {
  button: string;
  done: string;
  method: string;
  to?: Address;
  signature?: string;
  detail?: string;
  fields?: Field[];
  args?: (values: Values) => readonly unknown[];
  spend?: (values: Values) => bigint;
}

export function amount(value: string) {
  const raw = value.trim();
  if (!/^\d{1,12}(\.\d{1,18})?$/.test(raw)) throw new Error("Enter an amount in G$ with up to 18 decimal places.");
  const parsed = parseUnits(raw, 18);
  if (parsed <= 0n) throw new Error("Enter an amount greater than zero.");
  return parsed;
}

export function integer(value: string) {
  const raw = value.trim();
  if (!/^\d{1,78}$/.test(raw) || BigInt(raw) >= 2n ** 256n) throw new Error("Enter a valid whole number.");
  return BigInt(raw);
}

export function text(value: string, max = 96) {
  const clean = value.trim();
  if (!clean || new TextEncoder().encode(clean).length > max) throw new Error("Enter between 1 and " + max + " UTF-8 bytes.");
  return clean;
}

export function walletAddress(value: string, optional = false) {
  const raw = value.trim();
  if (optional && !raw) return zeroAddress;
  if (!isAddress(raw, { strict: false }) || raw.toLowerCase() === zeroAddress) throw new Error("Enter a valid Celo wallet address.");
  return getAddress(raw);
}
