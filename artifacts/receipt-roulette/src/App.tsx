import { type ChangeEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from '@/components/error-boundary';
import NotFound from '@/pages/not-found';
import {
  ArrowUpRight,
  Camera,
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
import type { Worker } from 'tesseract.js';

type Friend = { id: string; name: string; color: string; ink: string };
type FoodItem = { id: string; name: string; price: number; owners: string[] };
type GameMode = 'tip' | 'round';
type CurrencyCode = 'USD' | 'LBP' | 'EUR' | 'GBP' | 'CAD' | 'AUD' | 'AED' | 'SAR' | 'JPY' | 'INR';
type AppData = {
  amount: number;
  taxRate: number;
  currency: CurrencyCode;
  friends: Friend[];
  items: FoodItem[];
  mode: GameMode;
};
type GameResult = { friendId: string; extra: number; mode: GameMode };
type ScannedItem = { id: string; name: string; price: number; selected: boolean };
type ReceiptAlternative = { currency: CurrencyCode; factor: number; total: number };

const STORAGE_KEY = 'receipt-roulette-draft-v1';
const currencyOptions: { code: CurrencyCode; label: string }[] = [
  { code: 'USD', label: 'US Dollar' },
  { code: 'LBP', label: 'Lebanese Pound' },
  { code: 'EUR', label: 'Euro' },
  { code: 'GBP', label: 'British Pound' },
  { code: 'CAD', label: 'Canadian Dollar' },
  { code: 'AUD', label: 'Australian Dollar' },
  { code: 'AED', label: 'UAE Dirham' },
  { code: 'SAR', label: 'Saudi Riyal' },
  { code: 'JPY', label: 'Japanese Yen' },
  { code: 'INR', label: 'Indian Rupee' },
];
const currencyDecimals: Record<CurrencyCode, number> = {
  USD: 2, LBP: 0, EUR: 2, GBP: 2, CAD: 2, AUD: 2, AED: 2, SAR: 2, JPY: 0, INR: 2,
};
const currencyMarks: Record<CurrencyCode, string> = {
  USD: '$', LBP: 'LL', EUR: '€', GBP: '£', CAD: 'CA$', AUD: 'A$', AED: 'AED', SAR: 'SAR', JPY: '¥', INR: '₹',
};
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
  currency: 'USD',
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
      currency: currencyOptions.some((option) => option.code === parsed.currency)
        ? parsed.currency as CurrencyCode
        : starter.currency,
      friends: parsed.friends as Friend[],
      items: parsed.items as FoodItem[],
      mode: parsed.mode === 'round' ? 'round' : 'tip',
    };
  } catch {
    return starter;
  }
}

const money = (value: number, currency: CurrencyCode) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: currencyDecimals[currency],
    maximumFractionDigits: currencyDecimals[currency],
  }).format(Number.isFinite(value) ? value : 0);
const currencyMark = (currency: CurrencyCode) => currencyMarks[currency];
const currencyFactor = (currency: CurrencyCode) => 10 ** currencyDecimals[currency];
const roundForCurrency = (value: number, currency: CurrencyCode) => {
  const factor = currencyFactor(currency);
  return Math.round(value * factor) / factor;
};
const initials = (name: string) => name.trim().slice(0, 2).toUpperCase() || '?';
const cents = (value: number, currency: CurrencyCode) => Math.round(Math.max(0, value) * currencyFactor(currency));
function allocateCents(totalCents: number, weights: number[], factor: number) {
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
  return result.map((value) => value / factor);
}

function detectReceiptCurrency(text: string): CurrencyCode | null {
  const patterns: [CurrencyCode, RegExp][] = [
    ['LBP', /\bLBP\b|\bL\.?\s*L\.?\b|\bLEBANESE POUNDS?\b|\bLIVRE LIBANAISE\b|ل\.?\s*ل\.?/i],
    ['USD', /\bUSD\b|\$/i],
    ['EUR', /\bEUR\b|€/i],
    ['GBP', /\bGBP\b|£/i],
    ['CAD', /\bCAD\b|CA\$/i],
    ['AUD', /\bAUD\b|A\$/i],
    ['AED', /\bAED\b|د\.إ/i],
    ['SAR', /\bSAR\b|﷼/i],
    ['JPY', /\bJPY\b|¥/i],
    ['INR', /\bINR\b|₹/i],
  ];
  return patterns.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

function parseReceiptItems(text: string, currency: CurrencyCode | null): Omit<ScannedItem, 'selected'>[] {
  const excludedLine = /\b(subtotal|sub total|tax|vat|service charge|tip|gratuity|total|totl|t0tal|til|to\s*tay|balance|change|cash|visa|mastercard|payment|tender|discount|coupon|thank you|amount due|transaction)\b/i;
  const amountAtEnd = currency === 'LBP'
    ? /(?:[$€£₹]\s*)?((?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:[.,]\d{2})?)(?:\s*(?:LBP|L\.?\s*L\.?|USD|EUR|GBP|CAD|AUD|AED|SAR|JPY|INR|[A-Z°º]))?\s*$/i
    : /(?:[$€£₹]\s*)?((?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:[.,]\d{2})?)(?:\s*(?:LBP|L\.?\s*L\.?|USD|EUR|GBP|CAD|AUD|AED|SAR|JPY|INR|T))?\s*$/i;
  const amountOnly = /(?:[$€£₹]\s*)?(?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:[.,]\d{2})?\s*$/i;
  const parsed: Omit<ScannedItem, 'selected'>[] = [];

  for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line || excludedLine.test(line)) continue;

    const match = amountAtEnd.exec(line);
    if (!match || match.index === undefined) {
      const continuation = line.replace(/^[\s:;.,|•\-–—]+|[\s:;.,|•\-–—]+$/g, '').trim();
      const previous = parsed[parsed.length - 1];
      if (previous && continuation.length < 32 && !/\d/.test(continuation) && /\p{L}{2}/u.test(continuation)) {
        previous.name = `${previous.name} ${continuation}`;
      }
      continue;
    }
    const rawPrice = match[1];
    const commaIsDecimal = rawPrice.lastIndexOf(',') > rawPrice.lastIndexOf('.') && /,\d{2}$/.test(rawPrice);
    const normalizedPrice = commaIsDecimal
      ? rawPrice.replace(/\./g, '').replace(',', '.')
      : rawPrice.replace(/[,\s]/g, '');
    const price = Number(normalizedPrice);
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000_000) continue;

    let name = line.slice(0, match.index).trim();
    name = name.replace(amountOnly, '').trim();
    name = name.replace(/^\d+(?:\.\d+)?\s*(?:x|×)\s*/i, '');
    name = name.replace(/^\d+\s+\d+\s+/, '').replace(/^\d+\s+/, '');
    name = name.replace(/^[\s:;.,|•\-–—]+|[\s:;.,|•\-–—]+$/g, '').trim();
    if (!/\p{L}{2}/u.test(name)) continue;

    parsed.push({ id: `scan-${Date.now()}-${index}`, name, price });
  }

  return parsed.slice(0, 40);
}

function extractReceiptTotal(text: string, currency: CurrencyCode | null): number | null {
  if (!currency) return null;
  const lines = text.split(/\r?\n/);
  const markedLines = lines.filter((line) => {
    const hasCurrency = currency === 'LBP'
      ? /\bLBP\b|\bL\.?\s*L\.?\b|\bLL\b/i.test(line)
      : currency === 'USD'
        ? /\bUSD\b|\$/i.test(line)
        : currency === 'EUR'
          ? /\bEUR\b|€/i.test(line)
          : currency === 'GBP'
            ? /\bGBP\b|£/i.test(line)
            : currency === 'CAD'
              ? /\bCAD\b|CA\$/i.test(line)
              : currency === 'AUD'
                ? /\bAUD\b|A\$/i.test(line)
                : currency === 'AED'
                  ? /\bAED\b/i.test(line)
                  : currency === 'SAR'
                    ? /\bSAR\b|﷼/i.test(line)
                    : currency === 'JPY'
                      ? /\bJPY\b|¥/i.test(line)
                      : /\bINR\b|₹/i.test(line);
    return hasCurrency && /\b(total|amount due|balance|cash)\b/i.test(line);
  });
  const amounts = markedLines.flatMap((line) =>
    [...line.matchAll(/(?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:[.,]\d{2})?/g)].map((match) => {
      const raw = match[0].trim();
      const commaIsDecimal = raw.lastIndexOf(',') > raw.lastIndexOf('.') && /,\d{2}$/.test(raw);
      return Number(commaIsDecimal ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/[,\s]/g, ''));
    }),
  ).filter((amount) => Number.isFinite(amount) && amount > 0);
  return amounts.length ? Math.max(...amounts) : null;
}

function chooseReceiptItems(
  passes: { confidence: number; items: Omit<ScannedItem, 'selected'>[] }[],
  targetTotal: number | null,
): Omit<ScannedItem, 'selected'>[] {
  const usable = passes.filter((pass) => pass.items.length);
  if (!usable.length) return [];
  const score = (pass: typeof usable[number]) => pass.confidence + Math.min(pass.items.length, 10) * 4;
  const best = [...usable].sort((a, b) => score(b) - score(a))[0];
  if (!targetTotal || usable.length < 2 || !usable.every((pass) => pass.items.length === best.items.length)) {
    return best.items;
  }

  const items = best.items.map((item) => ({ ...item }));
  const optionsByIndex = items.map((_, index) => usable.map((pass) => pass.items[index]));
  const sum = () => items.reduce((total, item) => total + item.price, 0);
  for (let pass = 0; pass < items.length; pass += 1) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let index = 0; index < items.length; index += 1) {
          const currentSum = sum();
          const currentDifference = Math.abs(currentSum - targetTotal);
        let bestOption = items[index];
        let bestDifference = currentDifference;
        for (const option of optionsByIndex[index]) {
          const nextDifference = Math.abs(currentSum - items[index].price + option.price - targetTotal);
          if (nextDifference < bestDifference) {
            bestOption = option;
            bestDifference = nextDifference;
          }
        }
        if (bestOption !== items[index]) {
          items[index] = { ...bestOption };
          changed = true;
        }
      }
    }
  }
  return items;
}

async function enhanceReceiptImage(file: File): Promise<{ full: Blob; items: Blob }> {
  const bitmap = await createImageBitmap(file);
  try {
    const longestSide = Math.max(bitmap.width, bitmap.height);
    const scale = Math.min(2, 2600 / longestSide);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare receipt image.');
    context.filter = 'grayscale(1) contrast(1.5) brightness(1.06)';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const toJpeg = (source: HTMLCanvasElement) =>
      new Promise<Blob | null>((resolve) => source.toBlob(resolve, 'image/jpeg', 0.94));
    const full = await toJpeg(canvas);
    if (!full) throw new Error('Could not prepare receipt image.');
    const itemsCanvas = document.createElement('canvas');
    itemsCanvas.width = canvas.width;
    itemsCanvas.height = Math.max(1, Math.round(canvas.height * 0.7));
    const itemsContext = itemsCanvas.getContext('2d');
    if (!itemsContext) throw new Error('Could not prepare receipt image.');
    itemsContext.drawImage(canvas, 0, 0, canvas.width, itemsCanvas.height, 0, 0, itemsCanvas.width, itemsCanvas.height);
    const items = await toJpeg(itemsCanvas);
    if (!items) throw new Error('Could not prepare receipt image.');
    return { full, items };
  } finally {
    bitmap.close();
  }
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
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStatus, setScanStatus] = useState('Preparing photo');
  const [scanError, setScanError] = useState('');
  const [detectedCurrency, setDetectedCurrency] = useState<CurrencyCode | null>(null);
  const [receiptAlternative, setReceiptAlternative] = useState<ReceiptAlternative | null>(null);
  const [scannedItems, setScannedItems] = useState<ScannedItem[]>([]);
  const scanInputRef = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(draft)); } catch { /* local draft storage can be unavailable */ }
  }, [draft]);

  useEffect(() => () => timers.current.forEach(window.clearTimeout), []);

  const setField = (key: 'amount' | 'taxRate', value: number) => {
    setDraft((previous) => ({ ...previous, [key]: Math.max(0, Number.isFinite(value) ? value : 0) }));
    setResult(null);
  };
  const setCurrency = (currency: CurrencyCode) => {
    setDraft((previous) => ({ ...previous, currency }));
    setDetectedCurrency(null);
    setReceiptAlternative(null);
    setResult(null);
  };
  const formatMoney = (value: number) => money(value, draft.currency);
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
  const factor = currencyFactor(draft.currency);
  const amountCents = cents(draft.amount, draft.currency);
  const taxCents = Math.round(amountCents * draft.taxRate / 100);
  const roundedSubtotals = allocateCents(amountCents, personBreakdown.map(({ raw }) => itemSubtotal > 0 ? raw : 1), factor);
  const roundedTaxes = allocateCents(taxCents, roundedSubtotals, factor);
  const splitBreakdown = personBreakdown.map(({ friend }, index) => {
    const subtotal = roundedSubtotals[index] ?? 0;
    const tax = roundedTaxes[index] ?? 0;
    return { friend, subtotal, tax, due: subtotal + tax };
  });
  const billTotal = (amountCents + taxCents) / factor;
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
  const scanReceipt = async (file: File) => {
    setIsScanning(true);
    setScanProgress(0);
    setScanStatus('Preparing photo');
    setScanError('');
    setDetectedCurrency(null);
    setReceiptAlternative(null);
    setScannedItems([]);
    let worker: Worker | undefined;

    try {
      let enhancedImages: { full: Blob | File; items: Blob | File } = { full: file, items: file };
      try {
        enhancedImages = await enhanceReceiptImage(file);
      } catch {
        setScanStatus('Using original photo');
      }
      const { createWorker } = await import('tesseract.js');
      worker = await createWorker('eng', undefined, {
        logger: (message) => {
          if (message.status === 'recognizing text') {
            setScanStatus('Reading receipt');
            setScanProgress(Math.round(message.progress * 100));
          } else if (message.status.includes('language')) {
            setScanStatus('Loading OCR language');
          } else if (message.status.includes('core')) {
            setScanStatus('Starting OCR');
          }
        },
      });
      await worker.setParameters({ tessedit_pageseg_mode: '3' });
      const wholeReceipt = await worker.recognize(enhancedImages.full);
      const itemAreaAuto = await worker.recognize(enhancedImages.items);
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
      setScanStatus('Reading item lines');
      const itemArea = await worker.recognize(enhancedImages.items);
      const receiptText = `${wholeReceipt.data.text}\n${itemAreaAuto.data.text}\n${itemArea.data.text}`;
      const currency = detectReceiptCurrency(receiptText);
      const targetTotal = extractReceiptTotal(receiptText, currency);
      const alternate = currency
        ? currencyOptions
            .filter((option) => option.code !== currency)
            .map((option) => ({ currency: option.code, total: extractReceiptTotal(receiptText, option.code) }))
            .find((option) => option.total !== null && option.total > 0)
        : undefined;
      const candidates = chooseReceiptItems([
        { confidence: itemAreaAuto.data.confidence, items: parseReceiptItems(itemAreaAuto.data.text, currency) },
        { confidence: itemArea.data.confidence, items: parseReceiptItems(itemArea.data.text, currency) },
      ], targetTotal);
      if (!candidates.length) {
        setScanError('No item prices were clear enough to read. Try a brighter, flatter photo or add items manually.');
        return;
      }
      setDetectedCurrency(currency);
      if (currency && targetTotal && alternate?.total) {
        setReceiptAlternative({ currency: alternate.currency, total: alternate.total, factor: alternate.total / targetTotal });
      }
      setScannedItems(candidates.map((item) => ({ ...item, selected: true })));
    } catch {
      setScanError('Receipt reading did not finish. Try another photo or add items manually.');
    } finally {
      if (worker) await worker.terminate().catch(() => undefined);
      setIsScanning(false);
    }
  };
  const handleScanInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void scanReceipt(file);
  };
  const updateScannedItem = (id: string, changes: Partial<ScannedItem>) => {
    setScannedItems((previous) => previous.map((item) => item.id === id ? { ...item, ...changes } : item));
  };
  const convertScannedItems = () => {
    if (!receiptAlternative) return;
    setScannedItems((previous) => previous.map((item) => ({
      ...item,
      price: roundForCurrency(item.price * receiptAlternative.factor, receiptAlternative.currency),
    })));
    setDetectedCurrency(receiptAlternative.currency);
    setReceiptAlternative(null);
    setScanError('');
  };
  const applyScannedItems = (replaceCurrent: boolean) => {
    if (!replaceCurrent && detectedCurrency && detectedCurrency !== draft.currency) {
      setScanError(`This receipt appears to use ${detectedCurrency}, while the current bill uses ${draft.currency}. Change the currency or replace the current items.`);
      return;
    }
    const currency = replaceCurrent ? detectedCurrency ?? draft.currency : draft.currency;
    const items = scannedItems
      .filter((item) => item.selected && item.name.trim() && Number.isFinite(item.price) && item.price > 0)
      .map((item) => ({ id: `i-${item.id}`, name: item.name.trim(), price: roundForCurrency(item.price, currency), owners: [] }));
    if (!items.length) {
      setScanError('Select at least one item with a name and price.');
      return;
    }
    const scannedSubtotal = items.reduce((sum, item) => sum + item.price, 0);
    setDraft((previous) => ({
      ...previous,
      items: replaceCurrent ? items : [...previous.items, ...items],
      amount: replaceCurrent ? scannedSubtotal : previous.amount + scannedSubtotal,
      currency,
    }));
    setScannedItems([]);
    setScanError('');
    setDetectedCurrency(null);
    setReceiptAlternative(null);
  };
  const discardScan = () => {
    setScannedItems([]);
    setScanError('');
    setDetectedCurrency(null);
    setReceiptAlternative(null);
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
    const increment = draft.currency === 'LBP' ? 1000 : 1;
    const extra = draft.mode === 'tip'
      ? roundForCurrency(billTotal * 0.18, draft.currency)
      : roundForCurrency(Math.ceil(billTotal / increment) * increment - billTotal, draft.currency);
      setCountdown(null);
      setSpinning(false);
      setResult({ friendId: winnerId, extra: Math.max(0, roundForCurrency(extra, draft.currency)), mode: draft.mode });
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
            <strong>{formatMoney(billTotal)}</strong>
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
                  <div className="money-field"><span>{currencyMark(draft.currency)}</span><input aria-label="Bill subtotal" type="number" min="0" step={currencyDecimals[draft.currency] === 0 ? 1 : 0.01} value={draft.amount} onChange={(event) => setField('amount', Number(event.target.value))} data-testid="input-bill-amount" /></div>
                </label>
                <label>
                  <span className="field-label">Tax rate</span>
                  <div className="money-field"><input aria-label="Tax rate percent" type="number" min="0" step="0.01" value={draft.taxRate} onChange={(event) => setField('taxRate', Number(event.target.value))} data-testid="input-tax-rate" /><span>%</span></div>
                </label>
                <label className="currency-field-wrap">
                  <span className="field-label">Currency</span>
                  <div className="money-field currency-field">
                    <select
                      aria-label="Bill currency"
                      value={draft.currency}
                      onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
                      data-testid="select-bill-currency"
                    >
                      {currencyOptions.map((option) => <option key={option.code} value={option.code}>{option.label} ({option.code})</option>)}
                    </select>
                  </div>
                  <small className="currency-hint" data-testid="text-currency-hint">
                    {detectedCurrency
                      ? `Receipt currency detected: ${detectedCurrency}.`
                      : 'Changing currency does not convert amounts.'}
                  </small>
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
                    <label className="item-price"><span>{currencyMark(draft.currency)}</span><input aria-label={`Price for ${item.name || 'item'}`} type="number" min="0" step={currencyDecimals[draft.currency] === 0 ? 1 : 0.01} value={item.price} onChange={(event) => updateItem(item.id, { price: Number(event.target.value) })} data-testid={`input-item-price-${item.id}`} /></label>
                    <button className="small-remove" type="button" aria-label={`Remove ${item.name || 'item'}`} onClick={() => removeItem(item.id)} data-testid={`button-remove-item-${item.id}`}><X size={15} /></button>
                  </div>
                ))}
              </div>
              <div className="bill-actions">
                <button type="button" className="scan-receipt" onClick={() => scanInputRef.current?.click()} disabled={isScanning} data-testid="button-scan-receipt">
                  <Camera size={16} /> {isScanning ? 'Reading receipt…' : 'Scan receipt'}
                </button>
                <input
                  ref={scanInputRef}
                  className="scan-file-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleScanInput}
                  aria-label="Take or choose a receipt photo"
                  data-testid="input-receipt-photo"
                />
                <button type="button" className="add-item" onClick={addItem} data-testid="button-add-item"><Plus size={15} /> Add a food or drink</button>
              </div>
              {isScanning && (
                <div className="scan-progress" role="status" aria-live="polite" data-testid="status-scan-progress">
                  <span className="scan-progress-track"><span style={{ width: `${scanProgress}%` }} /></span>
                  <span>{scanStatus} · {scanProgress}%</span>
                </div>
              )}
              {scanError && <p className="scan-error" role="alert" data-testid="error-receipt-scan">{scanError}</p>}
              {scannedItems.length > 0 && (
                <div className="scan-review" data-testid="panel-scan-review">
                  <div className="scan-review-heading">
                    <div>
                      <strong>Review detected items</strong>
                      <p>
                        Check names and prices. Selected items are split evenly by default.
                        {detectedCurrency ? ` Receipt currency detected: ${detectedCurrency}.` : ''}
                      </p>
                      {receiptAlternative && (
                        <div className="receipt-alternative" data-testid="notice-alternate-currency">
                          <span>
                            Receipt also shows {money(receiptAlternative.total, receiptAlternative.currency)}.
                            Convert using the rate printed on this receipt.
                          </span>
                          <button type="button" onClick={convertScannedItems} data-testid="button-convert-receipt-currency">
                            Convert items to {receiptAlternative.currency}
                          </button>
                        </div>
                      )}
                    </div>
                    <button type="button" className="small-remove" aria-label="Discard scan" onClick={discardScan} data-testid="button-discard-scan"><X size={16} /></button>
                  </div>
                  <div className="scan-candidates">
                    {scannedItems.map((item) => (
                      <div className="scan-candidate" key={item.id} data-testid={`row-scan-item-${item.id}`}>
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(event) => updateScannedItem(item.id, { selected: event.target.checked })}
                          aria-label={`Select ${item.name}`}
                          data-testid={`checkbox-scan-item-${item.id}`}
                        />
                        <input
                          type="text"
                          value={item.name}
                          onChange={(event) => updateScannedItem(item.id, { name: event.target.value })}
                          aria-label={`Edit name for ${item.name}`}
                          data-testid={`input-scan-name-${item.id}`}
                        />
                        <label className="scan-price">
                          <span>{currencyMark(detectedCurrency ?? draft.currency)}</span>
                          <input
                            type="number"
                            min="0"
                            step={currencyDecimals[detectedCurrency ?? draft.currency] === 0 ? 1 : 0.01}
                            value={item.price}
                            onChange={(event) => updateScannedItem(item.id, { price: Number(event.target.value) })}
                            aria-label={`Edit price for ${item.name}`}
                            data-testid={`input-scan-price-${item.id}`}
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                  <div className="scan-review-actions">
                    <button type="button" className="scan-append" onClick={() => applyScannedItems(false)} disabled={!scannedItems.some((item) => item.selected && item.name.trim() && item.price > 0)} data-testid="button-add-scanned-items">
                      Add to current list
                    </button>
                    <button type="button" className="button-primary scan-replace" onClick={() => applyScannedItems(true)} disabled={!scannedItems.some((item) => item.selected && item.name.trim() && item.price > 0)} data-testid="button-replace-scanned-items">
                      Replace items & subtotal
                    </button>
                  </div>
                </div>
              )}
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
                      <span className="friend-share" data-testid={`display-friend-due-${friend.id}`}>{formatMoney(share?.due ?? 0)}</span>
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
                  <strong>Round it up</strong><span>{draft.currency === 'LBP' ? 'Winner covers up to the next 1,000 LL.' : 'Winner covers the change to the next whole unit.'}</span>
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
                    <strong>{resultPerson.name} adds {formatMoney(result.extra)}</strong>
                    <p>{result.mode === 'tip'
                      ? `Their share becomes ${formatMoney(dueAfterGame(result.friendId, splitBreakdown.find((row) => row.friend.id === result.friendId)?.due ?? 0))}.`
                      : `The group check rounds from ${formatMoney(billTotal)} to ${formatMoney(totalAfterGame)}.`}</p>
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
                    <strong className="due" data-testid={`amount-due-${friend.id}`}>{formatMoney(dueAfterGame(friend.id, due))}</strong>
                    <div className="summary-detail">
                      <span data-testid={`subtotal-${friend.id}`}>food {formatMoney(subtotal)}</span>
                      <span data-testid={`tax-share-${friend.id}`}>tax {formatMoney(tax)}</span>
                      {result?.friendId === friend.id && <span data-testid={`extra-share-${friend.id}`}>roulette +{formatMoney(result.extra)}</span>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="summary-total"><span>{result ? 'After roulette' : 'Bill total'}</span><strong data-testid="display-summary-total">{formatMoney(totalAfterGame)}</strong></div>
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
