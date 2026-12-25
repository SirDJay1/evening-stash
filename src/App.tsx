import { useEffect, useRef, useState, type FormEvent } from "react";
import { erc20Abi, formatUnits, parseAbi, zeroAddress, type Hash } from "viem";
import { RefreshButton } from "./components/ui/refresh-button";
import { chain, publicClient, writeContract } from "./lib/chain";
import { gdAddress, useGdBalance } from "./lib/goodbuild/gooddollar";
import { walletState } from "./lib/goodbuild/wallet";
import { useRead, useTx } from "./lib/hooks";
import { useWallet } from "./lib/useWallet";
import { shortAddress } from "./lib/utils";
import { CONTEXT, HEADING, INTRO, NAME } from "./product/copy";
import { abi, actions, address, display } from "./product/config";
import type { Action, Field, Snapshot } from "./product/types";

const view: { note: string; empty: string; ledger: string; actionTitle: string; metricLabels: string[];
  units?: string[]; rowUnit?: string; states?: string[]; mark: string; progress?: string } = display;

function number(value: bigint, unit?: string) {
  if (unit === "gd") {
    const [whole, fraction] = formatUnits(value, 18).split(".");
    const suffix = fraction ? "." + fraction : "";
    return BigInt(whole).toLocaleString("en-NG") + suffix + " G$";
  }
  if (unit === "date") return value ? new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos",
  }).format(Number(value) * 1000) + " WAT" : "—";
  if (unit === "block") return "#" + value.toLocaleString("en-NG");
  return value.toLocaleString("en-NG");
}

function Share() {
  const [message, setMessage] = useState("");
  async function share() {
    const url = new URL(window.location.href);
    url.hash = "";
    try {
      if (navigator.share) await navigator.share({ title: NAME, url: url.href });
      else {
        await navigator.clipboard.writeText(url.href);
        setMessage("Link copied.");
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setMessage("Copy the link from your address bar.");
    }
  }
  return <div className="share">
    <button type="button" className="quiet" onClick={() => void share()}>Share link <span aria-hidden>↗</span></button>
    <span className="share-status" role="status">{message}</span>
  </div>;
}

function Input({ field }: { field: Field }) {
  const decimal = field.kind === "amount";
  const multiline = field.kind === "text" && field.key === "message";
  const shared = { name: field.key, placeholder: field.example, required: !field.optional };
  return <label className="field"><span>{field.label}{field.optional ? " (optional)" : ""}</span>
    {multiline ? <textarea {...shared} rows={2} maxLength={96} /> :
      <input {...shared} inputMode={decimal ? "decimal" : field.kind === "integer" ? "numeric" : "text"}
        autoComplete="off" spellCheck={false} maxLength={96} />}
  </label>;
}

type Review = { action: Action; args: readonly unknown[]; spend: bigint };

function Transactions({ available, data, wallet }: { available: boolean; data?: Snapshot; wallet: ReturnType<typeof useWallet> }) {
  const tx = useTx();
  const balance = useGdBalance();
  const [review, setReview] = useState<Review>();
  const [receipt, setReceipt] = useState<{ hash: Hash; title: string }>();
  const [validation, setValidation] = useState("");
  const [phase, setPhase] = useState("");
  const [selected, setSelected] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const receiptHeading = useRef<HTMLHeadingElement>(null);
  const lock = useRef(false);
  const account = wallet.account;
  const choices = data && account ? actions(data, account) : [];
  const action = choices.find((item) => item.button === selected) ?? choices[0];
  const canWrite = Boolean(available && address && account && wallet.onRightNetwork && data);

  useEffect(() => {
    if (review && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!review && dialog.current?.open) dialog.current.close();
  }, [review]);

  useEffect(() => {
    if (receipt) receiptHeading.current?.focus();
  }, [receipt]);

  function prepare(event: FormEvent<HTMLFormElement>, item: Action) {
    event.preventDefault();
    if (!canWrite || tx.pending) return;
    tx.reset();
    setValidation("");
    try {
      const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
      const spend = item.spend?.(values) ?? 0n;
      const args = item.args?.(values) ?? [];
      if (spend && (!gdAddress || (balance.balance !== null && balance.balance < spend))) {
        throw new Error(gdAddress ? "Your wallet balance is below this amount." : "G$ is unavailable on this network.");
      }
      trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setReview({ action: item, args, spend });
    } catch (error) {
      setValidation(error instanceof Error ? error.message : "Check the details and try again.");
    }
  }

  async function send() {
    if (!review || !canWrite || !address || !account || lock.current) return;
    lock.current = true;
    setReview(undefined);
    const { action, args, spend } = review;
    try {
      const confirmed = await tx.run(async () => {
        if (spend && gdAddress) {
          const allowance = await publicClient.readContract({ address: gdAddress, abi: erc20Abi, functionName: "allowance", args: [account, address], authorizationList: undefined });
          if (allowance < spend) {
            setPhase("Approve the exact G$ amount in your wallet.");
            const approval = await writeContract({ address: gdAddress, abi: erc20Abi, functionName: "approve", args: [address, spend] });
            if (approval.status !== "success") throw new Error("The G$ approval did not confirm.");
          }
        }
        if (walletState().account !== account || walletState().chainId !== chain.id) throw new Error("The connected wallet or network changed. Review the transaction again.");
        setPhase("Sign in your wallet and wait for Celo to confirm.");
        return writeContract({ address: action.to ?? address, abi: action.signature ? parseAbi([action.signature]) : abi, functionName: action.method, args });
      });
      if (confirmed) setReceipt({ hash: confirmed.transactionHash, title: action.done });
    } finally {
      setPhase("");
      lock.current = false;
    }
  }

  return <section className="work panel" aria-labelledby="work-title">
    <h2 id="work-title">{view.actionTitle}</h2>
    {!address ? <p className="state">Wallet actions open when this app is published.</p>
      : !account ? <><p className="state">Connect a wallet on {wallet.networkName} to continue.</p>
          <button type="button" className="primary" disabled={wallet.connecting} onClick={() => void wallet.connect()}>{wallet.connecting ? "Check your wallet…" : "Connect wallet"}</button></>
      : wallet.wrongNetwork ? <><p className="state" role="status">Your wallet is on another network.</p>
          <button type="button" className="primary" onClick={() => void wallet.switchNetwork()}>Switch to {wallet.networkName}</button></>
      : !wallet.onRightNetwork || !data ? <p className="state" role="status">{available ? "Checking your wallet and the live record…" : "Refresh the live record to continue."}</p>
      : action ? <>
        {choices.length > 1 && <label className="field choice"><span>Choose an action</span>
          <select value={action.button} disabled={tx.pending} onChange={(event) => { setSelected(event.target.value); setValidation(""); tx.reset(); }}>
            {choices.map((item) => <option key={item.button}>{item.button}</option>)}
          </select>
        </label>}
        <form key={action.button} onSubmit={(event) => prepare(event, action)}>
          {action.fields?.map((field) => <Input key={field.key} field={field} />)}
          {action.detail && <p className="state">{action.detail}</p>}
          <button className="primary" type="submit" disabled={tx.pending}>{tx.pending ? "Waiting for confirmation…" : action.button}</button>
        </form>
        {balance.formatted && <p className="balance">Wallet balance {balance.formatted} G$</p>}
      </> : <p className="state">There’s no action available for this wallet right now. Check the live record for updates.</p>}
    {phase && <p className="state" role="status">{phase}</p>}
    {(validation || tx.error || wallet.error) && <p className="error" role="alert">{validation || tx.error || wallet.error}</p>}
    {receipt && <div className="receipt">
      <span aria-hidden>✓</span><div><h3 tabIndex={-1} ref={receiptHeading}>{receipt.title}</h3>
      <a href={chain.blockExplorers.default.url + "/tx/" + receipt.hash} target="_blank" rel="noreferrer">View receipt ↗</a></div>
    </div>}
    <dialog ref={dialog} aria-labelledby="review-title" onClose={() => { setReview(undefined); trigger.current?.focus(); }}>
      <h2 id="review-title">Review transaction</h2>
      <p>{review?.action.button}{review?.spend ? " · " + number(review.spend, "gd") : ""}</p>
      <p>{review?.spend ? "Your wallet may ask you to approve the exact G$ amount first. " : ""}Review the network fee in your wallet before signing.</p>
      <div className="dialog-actions">
        <button className="quiet" type="button" autoFocus onClick={() => dialog.current?.close()}>Go back</button>
        <button className="primary" type="button" onClick={() => void send()} disabled={!canWrite}>Confirm in wallet</button>
      </div>
    </dialog>
  </section>;
}

function Board({ wallet }: { wallet: ReturnType<typeof useWallet> }) {
  const account = wallet.account ?? zeroAddress;
  const read = useRead<Snapshot>(async () => {
    if (!address) throw new Error("This app opens when published.");
    const [metrics, rows] = await publicClient.readContract({ address, abi, functionName: "dashboard",
      args: [account], authorizationList: undefined });
    return { metrics, rows };
  }, [account], Boolean(address));

  return <main className="stage" id="board">
    <section className="intro panel" aria-labelledby="main-title">
      <div className="context">{CONTEXT}</div>
      <h1 id="main-title">{HEADING}</h1>
      <p>{INTRO}</p>
      <div className="sigil" aria-hidden><span>{view.mark}</span></div>
    </section>
    <section className="metrics panel" aria-label="Live figures">
      {read.data ? <dl>
        {view.metricLabels.map((label, index) => <div key={label}>
          <dt>{label}</dt><dd data-testid={index === 0 ? "live-metric" : undefined}>{number(read.data!.metrics[index], view.units?.[index])}</dd>
        </div>)}
      </dl> : <p role="status">{address ? (read.error ? "Figures unavailable." : "Reading live figures…") : "Live values open when this app is published."}</p>}
      {view.progress && read.data && <label className="progress">
        <span className="visually-hidden">{view.progress}</span>
        <progress value={Number(read.data.metrics[0])} max={Number(read.data.metrics[1])} />
      </label>}
      {address && <RefreshButton read={read} label="Refresh live record" className="refresh" />}
    </section>
    <Transactions available={!read.error} data={read.data} wallet={wallet} />
    <section className="ledger panel" aria-labelledby="ledger-title">
      <h2 id="ledger-title">{view.ledger}</h2>
      {read.error && <p className="error" role="alert">The live record couldn’t load. Use Refresh live record to try again.</p>}
      {read.data?.rows.length ? <ol>
        {read.data.rows.map((row) => <li key={[row.id, row.person, row.state].join(":")}>
          <div><strong>{row.title}</strong><div className="entry-meta">
            <span>#{String(row.id)}</span>{row.person !== zeroAddress && <span>{shortAddress(row.person)}</span>}
            {view.states?.[row.state] && <span>{view.states[row.state]}</span>}
          </div></div>
          {view.rowUnit && <span className="entry-amount">{number(row.amount, view.rowUnit)}</span>}
        </li>)}
      </ol> : !read.error && <p className="empty">{read.loading ? "Checking for updates…" : view.empty}</p>}
    </section>
    <aside className="note">{view.note}</aside>
  </main>;
}

export default function App() {
  const wallet = useWallet();
  return <div className="product">
    <a className="skip" href="#board">Skip to app</a>
    <header className="top">
      <div className="brand"><span aria-hidden>{view.mark}</span>{NAME}</div>
      <div className="top-actions">
        <Share />
        {wallet.account && <button className="quiet disconnect" aria-label="Disconnect wallet" type="button"
          onClick={() => void wallet.disconnect()}>{shortAddress(wallet.account)} <span aria-hidden>×</span></button>}
      </div>
    </header>
    <Board key={wallet.account ?? "guest"} wallet={wallet} />
  </div>;
}
