import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from '@/components/error-boundary';
import NotFound from '@/pages/not-found';
import {
  ArrowUpRight,
  Check,
  CircleDollarSign,
  Plus,
  ReceiptText,
  RotateCw,
  Sparkles,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

type Friend = { id: string; name: string; color: string; ink: string };
type FoodItem = { id: string; name: string; price: number; owners: string[] };
type GameMode = 'tip' | 'round';
type AppData = {
  amount: number;
  taxRate: number;
  friends: Friend[];
  items: FoodItem[];
  mode: GameMode;
};
type GameResult = { friendId: string; extra: number; mode: GameMode };

const STORAGE_KEY = 'receipt-roulette-draft-v1';
const colors = [
  ['#d7ff66', '#344319'],
  ['#e7d9ff', '#503a86'],
  ['#ffd9c8', '#8d4b2c'],
  ['#ccebe6', '#246b5f'],
  ['#ffe5a8', '#765618'],
  ['#f4d5e2', '#8e4565'],
  ['#d5e6ff', '#3f5b8a'],
];
const starter: AppData = {
  amount: 126.5,
  taxRate: 8.25,
  mode: 'tip',
  friends: [
    { id: 'f-ava', name: 'Ava', color: colors[0][0], ink: colors[0][1] },
    { id: 'f-milo', name: 'Milo', color: colors[1][0], ink: colors[1][1] },
    { id: 'f-jules', name: 'Jules', color: colors[2][0], ink: colors[2][1] },
    { id: 'f-sam', name: 'Sam', color: colors[3][0], ink: colors[3][1] },
  ],
  items: [
    { id: 'i-1', name: 'Crispy artichokes', price: 16, owners: ['f-ava', 'f-milo', 'f-jules'] },
    { id: 'i-2', name: 'Mushroom pizza', price: 28, owners: ['f-ava', 'f-milo'] },
    { id: 'i-3', name: 'Rigatoni alla vodka', price: 24, owners: ['f-jules'] },
    { id: 'i-4', name: 'Market salad', price: 18.5, owners: ['f-sam', 'f-ava'] },
    { id: 'i-5', name: 'Drinks & dessert', price: 40, owners: ['f-milo', 'f-jules', 'f-sam'] },
  ],
};

function loadDraft(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return starter;
    const parsed = JSON.parse(raw) as Partial<AppData>;
    if (!Array.isArray(parsed.friends) || !Array.isArray(parsed.items)) return starter;
    return {
      amount: Number.isFinite(Number(parsed.amount)) ? Number(parsed.amount) : starter.amount,
      taxRate: Number.isFinite(Number(parsed.taxRate)) ? Number(parsed.taxRate) : starter.taxRate,
      friends: parsed.friends as Friend[],
      items: parsed.items as FoodItem[],
      mode: parsed.mode === 'round' ? 'round' : 'tip',
    };
  } catch {
    return starter;
  }
}

const money = (value: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number.isFinite(value) ? value : 0);
const initials = (name: string) => name.trim().slice(0, 2).toUpperCase() || '?';
const cents = (value: number) => Math.round(Math.max(0, value) * 100);
function allocateCents(totalCents: number, weights: number[]) {
  if (!weights.length) return [];
  const totalWeight = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  const effectiveWeights = totalWeight > 0 ? weights.map((weight) => Math.max(0, weight)) : weights.map(() => 1);
  const denominator = effectiveWeights.reduce((sum, weight) => sum + weight, 0);
  const exact = effectiveWeights.map((weight) => totalCents * weight / denominator);
  const result = exact.map(Math.floor);
  const centsLeft = totalCents - result.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact.map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < centsLeft; i += 1) result[byRemainder[i % byRemainder.length].index] += 1;
  return result.map((value) => value / 100);
}

function Avatar({ friend, testId }: { friend: Friend; testId: string }) {
  return (
    <span className="avatar" style={{ backgroundColor: friend.color, color: friend.ink }} data-testid={testId}>
      {initials(friend.name)}
    </span>
  );
}

function Home() {
  const [draft, setDraft] = useState<AppData>(loadDraft);
  const [newFriend, setNewFriend] = useState('');
  const [participants, setParticipants] = useState<string[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<GameResult | null>(null);
  const [gameError, setGameError] = useState('');
  const timers = useRef<number[]>([]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(draft)); } catch { /* local draft storage can be unavailable */ }
  }, [draft]);

  useEffect(() => () => timers.current.forEach(window.clearTimeout), []);

  const setField = (key: 'amount' | 'taxRate', value: number) => {
    setDraft((previous) => ({ ...previous, [key]: Math.max(0, Number.isFinite(value) ? value : 0) }));
    setResult(null);
  };
  const updateItem = (id: string, changes: Partial<FoodItem>) => {
    setDraft((previous) => ({
      ...previous,
      items: previous.items.map((item) => item.id === id ? { ...item, ...changes } : item),
    }));
    setResult(null);
  };
  const itemSubtotal = useMemo(() => draft.items.reduce((sum, item) => sum + Math.max(0, Number(item.price) || 0), 0), [draft.items]);
  const personBreakdown = useMemo(() => draft.friends.map((friend) => {
    const raw = draft.items.reduce((sum, item) => {
      if (!draft.friends.length) return sum;
      if (!item.owners.length) return sum + Math.max(0, Number(item.price) || 0) / draft.friends.length;
      if (!item.owners.includes(friend.id)) return sum;
      return sum + Math.max(0, Number(item.price) || 0) / item.owners.length;
    }, 0);
    return { friend, raw };
  }), [draft.friends, draft.items]);
  const amountCents = cents(draft.amount);
  const taxCents = Math.round(amountCents * draft.taxRate / 100);
  const roundedSubtotals = allocateCents(amountCents, personBreakdown.map(({ raw }) => itemSubtotal > 0 ? raw : 1));
  const roundedTaxes = allocateCents(taxCents, roundedSubtotals);
  const splitBreakdown = personBreakdown.map(({ friend }, index) => {
    const subtotal = roundedSubtotals[index] ?? 0;
    const tax = roundedTaxes[index] ?? 0;
    return { friend, subtotal, tax, due: subtotal + tax };
  });
  const taxTotal = taxCents / 100;
  const billTotal = (amountCents + taxCents) / 100;
  const selectedPeople = useMemo(() => participants.filter((id) => draft.friends.some((friend) => friend.id === id)), [participants, draft.friends]);
  const resultPerson = result ? draft.friends.find((friend) => friend.id === result.friendId) : undefined;

  const addFriend = () => {
    const name = newFriend.trim();
    if (!name) return;
    const color = colors[draft.friends.length % colors.length];
    const friend: Friend = { id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name, color: color[0], ink: color[1] };
    setDraft((previous) => ({ ...previous, friends: [...previous.friends, friend] }));
    setNewFriend('');
  };
  const removeFriend = (id: string) => {
    setDraft((previous) => ({
      ...previous,
      friends: previous.friends.filter((friend) => friend.id !== id),
      items: previous.items.map((item) => ({ ...item, owners: item.owners.filter((owner) => owner !== id) })),
    }));
    setParticipants((previous) => previous.filter((person) => person !== id));
    setResult(null);
  };
  const addItem = () => {
    const id = `i-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setDraft((previous) => ({ ...previous, items: [...previous.items, { id, name: '', price: 0, owners: [] }] }));
  };
  const removeItem = (id: string) => {
    setDraft((previous) => ({ ...previous, items: previous.items.filter((item) => item.id !== id) }));
    setResult(null);
  };
  const toggleOwner = (item: FoodItem, friendId: string) => {
    const owners = item.owners.includes(friendId)
      ? item.owners.filter((id) => id !== friendId)
      : [...item.owners, friendId];
    updateItem(item.id, { owners });
  };
  const toggleParticipant = (id: string) => {
    setParticipants((previous) => previous.includes(id) ? previous.filter((person) => person !== id) : [...previous, id]);
    setGameError('');
    setResult(null);
  };
  const startRound = () => {
    if (spinning) return;
    if (!selectedPeople.length) {
      setGameError('Invite at least one person into the round first.');
      return;
    }
    setResult(null);
    setGameError('');
    setCountdown(3);
    setSpinning(true);
    let remaining = 3;
    const tick = () => {
      remaining -= 1;
      if (remaining > 0) {
        setCountdown(remaining);
        timers.current.push(window.setTimeout(tick, 1000));
        return;
      }
      const winnerId = selectedPeople[Math.floor(Math.random() * selectedPeople.length)];
    const extra = draft.mode === 'tip' ? Math.round(billTotal * 0.18 * 100) / 100 : Math.ceil(billTotal * 100) / 100 - billTotal;
      setCountdown(null);
      setSpinning(false);
      setResult({ friendId: winnerId, extra: Math.max(0, Math.round(extra * 100) / 100), mode: draft.mode });
    };
    timers.current.push(window.setTimeout(tick, 1000));
  };
  const replay = () => {
    setResult(null);
    setCountdown(null);
    setSpinning(false);
    setGameError('');
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
  };
  const resultLabel = result?.mode === 'tip' ? 'on the tip' : 'rounding up';
  const totalAfterGame = billTotal + (result?.extra ?? 0);
  const dueAfterGame = (id: string, due: number) => due + (result?.friendId === id ? result.extra : 0);

  return (
    <main className="app-shell">
      <div className="app-container">
        <header className="topline">
          <div className="brand" data-testid="text-brand">
            <span className="brand-mark"><ReceiptText size={19} strokeWidth={2.5} /></span>
            receipt roulette
          </div>
          <div className="save-note" data-testid="status-draft-saved"><span className="save-dot" /> draft saved on this device</div>
        </header>

        <section className="hero">
          <div>
            <div className="eyebrow">The check is here. Make it a game.</div>
            <h1>Split it.<br /><span>Spin for it.</span></h1>
            <p>Build the bill, tap who’s in, and let fate handle the tip.</p>
          </div>
          <div className="bill-total-chip" data-testid="display-bill-total">
            <small>Bill + tax</small>
            <strong>{money(billTotal)}</strong>
          </div>
        </section>

        <div className="workspace">
          <div className="main-column">
            <section className="panel" aria-labelledby="bill-heading">
              <div className="panel-head">
                <div>
                  <h2 className="panel-title" id="bill-heading"><ReceiptText size={18} /> The bill</h2>
                  <p className="panel-subtitle">Start with the receipt, then share each dish.</p>
                </div>
                <span className="section-kicker">01 / 02</span>
              </div>
              <div className="bill-inputs">
                <label>
                  <span className="field-label">Food & drinks subtotal</span>
                  <div className="money-field"><span>$</span><input aria-label="Bill subtotal" type="number" min="0" step="0.01" value={draft.amount} onChange={(event) => setField('amount', Number(event.target.value))} data-testid="input-bill-amount" /></div>
                </label>
                <label>
                  <span className="field-label">Tax rate</span>
                  <div className="money-field"><input aria-label="Tax rate percent" type="number" min="0" step="0.01" value={draft.taxRate} onChange={(event) => setField('taxRate', Number(event.target.value))} data-testid="input-tax-rate" /><span>%</span></div>
                </label>
              </div>
              <div className="items-list">
                {draft.items.length === 0 ? (
                  <div className="item-empty" data-testid="empty-items">No dishes yet. Add a line item to start splitting the bill.</div>
                ) : draft.items.map((item) => (
                  <div className="item-row" key={item.id} data-testid={`row-item-${item.id}`}>
                    <div className="item-name">
                      <input aria-label="Food item name" value={item.name} placeholder="Name this item" onChange={(event) => updateItem(item.id, { name: event.target.value })} data-testid={`input-item-name-${item.id}`} />
                      <div className="item-owners" aria-label={`People sharing ${item.name || 'this item'}`}>
                        {draft.friends.map((friend) => (
                          <button type="button" key={friend.id} className={`owner-chip${item.owners.includes(friend.id) ? ' selected' : ''}`} onClick={() => toggleOwner(item, friend.id)} aria-pressed={item.owners.includes(friend.id)} data-testid={`toggle-item-owner-${item.id}-${friend.id}`}>
                            {friend.name}
                          </button>
                        ))}
                        {!draft.friends.length && <span className="owner-chip">Add friends below</span>}
                      </div>
                    </div>
                    <label className="item-price"><span>$</span><input aria-label={`Price for ${item.name || 'item'}`} type="number" min="0" step="0.01" value={item.price} onChange={(event) => updateItem(item.id, { price: Number(event.target.value) })} data-testid={`input-item-price-${item.id}`} /></label>
                    <button className="small-remove" type="button" aria-label={`Remove ${item.name || 'item'}`} onClick={() => removeItem(item.id)} data-testid={`button-remove-item-${item.id}`}><X size={15} /></button>
                  </div>
                ))}
              </div>
              <button type="button" className="add-item" onClick={addItem} data-testid="button-add-item"><Plus size={15} /> Add a food or drink</button>
            </section>

            <section className="panel" aria-labelledby="friends-heading">
              <div className="panel-head">
                <div>
                  <h2 className="panel-title" id="friends-heading"><UsersRound size={18} /> At the table</h2>
                  <p className="panel-subtitle">Edit your crew. Assign each item to its people.</p>
                </div>
                <span className="section-kicker">{draft.friends.length} friends</span>
              </div>
              <div className="friends-list">
                {draft.friends.length === 0 ? (
                  <div className="item-empty" data-testid="empty-friends">Your table is empty. Add a name to get started.</div>
                ) : draft.friends.map((friend) => {
                  const share = splitBreakdown.find((entry) => entry.friend.id === friend.id);
                  return (
                    <div className="friend-row" key={friend.id} data-testid={`row-friend-${friend.id}`}>
                      <Avatar friend={friend} testId={`avatar-friend-${friend.id}`} />
                      <input className="friend-name" aria-label="Friend name" value={friend.name} onChange={(event) => setDraft((previous) => ({ ...previous, friends: previous.friends.map((person) => person.id === friend.id ? { ...person, name: event.target.value } : person) }))} data-testid={`input-friend-name-${friend.id}`} />
                      <span className="friend-share" data-testid={`display-friend-due-${friend.id}`}>{money(share?.due ?? 0)}</span>
                      <button className="remove-friend" type="button" aria-label={`Remove ${friend.name}`} onClick={() => removeFriend(friend.id)} data-testid={`button-remove-friend-${friend.id}`}><Trash2 size={15} /></button>
                    </div>
                  );
                })}
              </div>
              <form className="add-friend-line" onSubmit={(event) => { event.preventDefault(); addFriend(); }}>
                <input aria-label="New friend name" placeholder="Add someone to the table" value={newFriend} onChange={(event) => setNewFriend(event.target.value)} data-testid="input-new-friend" />
                <button type="submit" className="button-primary" disabled={!newFriend.trim()} data-testid="button-add-friend"><Plus size={15} /> Add</button>
              </form>
            </section>
          </div>

          <aside className="side-column">
            <section className="panel roulette-panel" aria-labelledby="roulette-heading">
              <div className="panel-head">
                <div>
                  <h2 className="panel-title" id="roulette-heading"><Sparkles size={18} /> Tip roulette</h2>
                  <p className="panel-subtitle">One spin. One lucky (or unlucky) friend.</p>
                </div>
                <span className="section-kicker">02 / 02</span>
              </div>
              <div className="roulette-body">
                <div className="mode-grid" role="group" aria-label="Roulette mode">
                  <button type="button" className={`mode-option${draft.mode === 'tip' ? ' active' : ''}`} aria-pressed={draft.mode === 'tip'} onClick={() => { setDraft((previous) => ({ ...previous, mode: 'tip' })); setResult(null); }} data-testid="button-mode-tip">
                    <strong>Cover the tip</strong><span>Winner picks up an 18% tip.</span>
                  </button>
                  <button type="button" className={`mode-option${draft.mode === 'round' ? ' active' : ''}`} aria-pressed={draft.mode === 'round'} onClick={() => { setDraft((previous) => ({ ...previous, mode: 'round' })); setResult(null); }} data-testid="button-mode-round">
                    <strong>Round it up</strong><span>Winner covers the change to the next dollar.</span>
                  </button>
                </div>
                <div className={`roulette-stage${spinning ? ' spinning' : ''}`} data-testid="status-roulette" aria-live="polite">
                  <div className="spin-orb">{countdown !== null ? <span className="count-number" data-testid="text-countdown">{countdown}</span> : resultPerson ? <Check size={25} /> : <Sparkles size={23} />}</div>
                  <div className="spin-copy">
                    <strong data-testid="text-roulette-state">{spinning ? 'The wheel is deciding…' : resultPerson ? `${resultPerson.name} got picked!` : 'Ready when you are'}</strong>
                    <span>{spinning ? 'Hold tight. The check is in motion.' : resultPerson ? `Fate landed on ${resultPerson.name}.` : 'Tap in your players, then spin.'}</span>
                  </div>
                </div>
                <div className="participant-label"><span>Who’s playing?</span><b data-testid="display-player-count">{selectedPeople.length} in</b></div>
                <div className="participants">
                  {draft.friends.length === 0 ? (
                    <div className="empty-participants" data-testid="empty-participants">Add friends at the table before starting a round.</div>
                  ) : draft.friends.map((friend) => {
                    const isIn = selectedPeople.includes(friend.id);
                    return (
                      <button
                        type="button"
                        className={`participant${isIn ? ' in' : ''}`}
                        key={friend.id}
                        aria-pressed={isIn}
                        onPointerDown={() => toggleParticipant(friend.id)}
                        onClick={(event) => { if (event.detail === 0) toggleParticipant(friend.id); }}
                        data-testid={`toggle-participant-${friend.id}`}
                      >
                        <Avatar friend={friend} testId={`avatar-participant-${friend.id}`} />
                        {friend.name}{isIn && <Check size={13} />}
                      </button>
                    );
                  })}
                </div>
                <p className="participant-hint" data-testid="text-participant-hint">Tap a name to join. Multiple people can press together.</p>
                {gameError && <p className="error-message" role="alert" data-testid="error-game">{gameError}</p>}
                <div className="roulette-actions">
                  {!result ? (
                    <button type="button" className="button-primary" onClick={startRound} disabled={spinning} data-testid="button-start-round">
                      {spinning ? <><RotateCw size={15} /> Spinning…</> : <><Sparkles size={15} /> Spin the roulette <ArrowUpRight size={15} /></>}
                    </button>
                  ) : (
                    <button type="button" className="button-primary" onClick={replay} data-testid="button-replay"><RotateCw size={15} /> Play another round</button>
                  )}
                </div>
                {result && resultPerson && (
                  <div className="result-banner" data-testid="result-winner">
                    <small>the table has spoken · {resultLabel}</small>
                    <strong>{resultPerson.name} adds {money(result.extra)}</strong>
                    <p>{result.mode === 'tip'
                      ? `Their share becomes ${money(dueAfterGame(result.friendId, splitBreakdown.find((row) => row.friend.id === result.friendId)?.due ?? 0))}.`
                      : `The group check rounds from ${money(billTotal)} to ${money(totalAfterGame)}.`}</p>
                  </div>
                )}
              </div>
            </section>

            <section className="panel summary-panel" aria-labelledby="summary-heading">
              <div className="panel-head">
                <div>
                  <h2 className="panel-title" id="summary-heading"><CircleDollarSign size={18} /> The split</h2>
                  <p className="panel-subtitle">A fair share, down to the cent.</p>
                </div>
              </div>
              <div className="summary-rows">
                {draft.friends.length === 0 ? (
                  <div className="item-empty" data-testid="empty-split">Add someone to see their share of the bill.</div>
                ) : splitBreakdown.map(({ friend, subtotal, tax, due }) => (
                  <div className="summary-row" key={friend.id} data-testid={`summary-person-${friend.id}`}>
                    <div className="summary-person"><Avatar friend={friend} testId={`avatar-summary-${friend.id}`} /><span>{friend.name}</span></div>
                    <strong className="due" data-testid={`amount-due-${friend.id}`}>{money(dueAfterGame(friend.id, due))}</strong>
                    <div className="summary-detail">
                      <span data-testid={`subtotal-${friend.id}`}>food {money(subtotal)}</span>
                      <span data-testid={`tax-share-${friend.id}`}>tax {money(tax)}</span>
                      {result?.friendId === friend.id && <span data-testid={`extra-share-${friend.id}`}>roulette +{money(result.extra)}</span>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="summary-total"><span>{result ? 'After roulette' : 'Bill total'}</span><strong data-testid="display-summary-total">{money(totalAfterGame)}</strong></div>
              <p className="tax-note" data-testid="text-tax-explanation">Tax is shared in proportion to each person’s assigned food and drink subtotal. Item amounts are scaled to match the bill subtotal.</p>
            </section>
          </aside>
        </div>
        <p className="footer-note" data-testid="text-footer-note">Good food. Good friends. No awkward math.</p>
      </div>
    </main>
  );
}

function Router() {
  return (
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={Home} />
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter>;
}

export default App;
