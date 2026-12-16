"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { useSession } from "@/hooks/use-session";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Spinner, Badge, Card } from "@/components/ui/misc";
import { Money } from "@/components/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { PageHeader, Table, Tr, Td, useAction, useList } from "@/components/admin/common";
import { StockTabs } from "@/components/admin/stock-tabs";
import { FREIGHT_MODE_LABEL, allocateFreight, freightBasis, landedUnitPrice, type FreightLine, type FreightMode } from "@/lib/freight";
import { PO_STATUS_LABEL, fmtQty, type PurchaseOrder, type Supplier, type SupplierProduct, type Suggestion } from "@/components/admin/stock-types";

type Line = { supplierProductId: string; quantity: string; unitPrice: string };
type Form = { id?: string; supplierId: string; expectedAt: string; notes: string; lines: Line[]; freight: string; freightMode: FreightMode };
type FreightArticle = FreightLine & { name: string };
const MODES: FreightMode[] = ["VALUE", "WEIGHT", "VOLUME"];
/** Articles sans poids (ou sans volume) : tant qu'il en reste, cette répartition n'est pas proposée. */
const missingFor = (mode: FreightMode, lines: FreightArticle[]) => (mode === "VALUE" ? [] : [...new Set(lines.filter((l) => freightBasis(mode, { ...l, quantity: 1 }) <= 0).map((l) => l.name))]);

/** Fret de l'arrivage et bouton de répartition à trois positions (valeur, poids, volume). */
function FreightFields({ freight, mode, lines, onChange }: { freight: string; mode: FreightMode; lines: FreightArticle[]; onChange: (v: { freight: string; freightMode: FreightMode }) => void }) {
  const blocked = MODES.filter((m) => m !== "VALUE" && missingFor(m, lines).length > 0);
  const current = missingFor(mode, lines);
  return (
    <div className="rounded-xl surface-2 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Fret et frais d'approche (F)" className="w-56"><Input type="number" min="0" value={freight} onChange={(e) => onChange({ freight: e.target.value, freightMode: mode })} placeholder="0" /></Field>
        <div>
          <span className="mb-1 block text-sm font-semibold">Répartition du fret</span>
          <div role="group" aria-label="Répartition du fret" className="inline-flex overflow-hidden rounded-lg border border-black/10 dark:border-white/15">
            {MODES.map((m) => <button key={m} type="button" aria-pressed={mode === m} disabled={blocked.includes(m) && mode !== m} onClick={() => onChange({ freight, freightMode: m })} className={`touch px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${mode === m ? "bg-lagon-600 text-white" : "hover:surface-2"}`}>{FREIGHT_MODE_LABEL[m]}</button>)}
          </div>
        </div>
      </div>
      {current.length ? <p className="mt-2 text-xs font-semibold text-red-600">Répartition au {mode === "WEIGHT" ? "poids" : "volume"} impossible : renseignez le {mode === "WEIGHT" ? "poids" : "volume"} du colis pour {current.join(", ")} (onglet Fournisseurs).</p>
        : blocked.length ? <p className="mt-2 text-xs text-muted">{blocked.map((m) => `${FREIGHT_MODE_LABEL[m]} : à compléter pour ${missingFor(m, lines).join(", ")}`).join(" · ")} (poids et volume du colis, onglet Fournisseurs).</p>
        : <p className="mt-2 text-xs text-muted">Le fret est réparti entre les lignes et entre dans le coût des ingrédients à la réception.</p>}
    </div>
  );
}

export default function PurchaseOrdersPage() {
  const { can, timezone } = useSession();
  const act = useAction();
  const manage = can("stock.manage");
  const [status, setStatus] = useState("");
  const orders = useList<PurchaseOrder[]>(["stock", "purchase-orders", status], `/api/purchase-orders${status ? `?status=${status}` : ""}`);
  const suppliers = useList<Supplier[]>(["stock", "suppliers"], "/api/suppliers");
  const suggestions = useList<Suggestion[]>(["stock", "suggest"], "/api/stock/suggest");
  const [form, setForm] = useState<Form | null>(null);
  const [view, setView] = useState<PurchaseOrder | null>(null);
  const [receive, setReceive] = useState<{ po: PurchaseOrder; qty: Record<string, string> } | null>(null);
  const [freightEdit, setFreightEdit] = useState<{ po: PurchaseOrder; freight: string; freightMode: FreightMode } | null>(null);
  const sps = useQuery({ queryKey: ["stock", "supplier-products", form?.supplierId ?? ""], queryFn: () => api.get<SupplierProduct[]>(`/api/suppliers/${form?.supplierId}/products`), enabled: !!form?.supplierId });
  const sp = (id: string) => sps.data?.find((x) => x.id === id);
  const total = (f: Form) => f.lines.reduce((a, l) => a + Math.round(Number(l.quantity || 0) * Number(l.unitPrice || sp(l.supplierProductId)?.lastPrice || 0)), 0);
  /** Lignes du formulaire vues par le calcul du fret (même calcul que le serveur) : `null` pour une ligne incomplète. */
  const formArticles = (f: Form): (FreightArticle | null)[] => f.lines.map((l) => { const p = sp(l.supplierProductId); return p && Number(l.quantity) > 0 ? { name: p.name, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice || p.lastPrice || 0), packWeightKg: p.packWeightKg, packVolumeM3: p.packVolumeM3 } : null; });
  const poArticles = (po: PurchaseOrder): FreightArticle[] => po.lines.map((l) => ({ name: l.supplierProduct.name, quantity: l.quantity, unitPrice: l.unitPrice, packWeightKg: l.supplierProduct.packWeightKg, packVolumeM3: l.supplierProduct.packVolumeM3 }));
  const badge = (s: string) => <Badge color={s === "RECEIVED" ? "green" : s === "PARTIALLY_RECEIVED" ? "orange" : s === "SENT" ? "blue" : s === "CANCELLED" ? "red" : "gray"}>{PO_STATUS_LABEL[s]}</Badge>;
  const inv = [["stock"]];

  const save = async () => {
    if (!form) return;
    const body = { supplierId: form.supplierId, expectedAt: form.expectedAt || null, notes: form.notes || null, freight: Math.max(0, Math.round(Number(form.freight || 0))), freightMode: form.freightMode, lines: form.lines.filter((l) => l.supplierProductId && Number(l.quantity) > 0).map((l) => ({ supplierProductId: l.supplierProductId, quantity: Number(l.quantity), unitPrice: l.unitPrice ? Number(l.unitPrice) : null })) };
    const r = await act(() => (form.id ? api.patch(`/api/purchase-orders/${form.id}`, { expectedAt: body.expectedAt, notes: body.notes, lines: body.lines, freight: body.freight, freightMode: body.freightMode }) : api.post("/api/purchase-orders", body)), { success: "Bon enregistré", invalidate: inv });
    if (r) setForm(null);
  };
  const fromSuggestion = (s: Suggestion) => setForm({ supplierId: s.supplier.id, expectedAt: "", notes: "Suggestion automatique (ingrédients sous le seuil)", freight: "", freightMode: "VALUE", lines: s.lines.map((l) => ({ supplierProductId: l.supplierProductId, quantity: String(l.suggestedPacks), unitPrice: String(l.unitPrice) })) });
  const saveFreight = async () => {
    if (!freightEdit) return;
    const r = await act(() => api.patch(`/api/purchase-orders/${freightEdit.po.id}`, { freight: Math.max(0, Math.round(Number(freightEdit.freight || 0))), freightMode: freightEdit.freightMode }), { success: "Fret enregistré", invalidate: inv });
    if (r) { setFreightEdit(null); setView(null); }
  };
  const doReceive = async () => {
    if (!receive) return;
    const r = await act(() => api.post(`/api/purchase-orders/${receive.po.id}/receive`, { lines: receive.po.lines.map((l) => ({ lineId: l.id, receivedQty: Number(receive.qty[l.id] ?? l.receivedQty) })) }), { success: "Réception enregistrée, stock mis à jour", invalidate: [...inv, ["pos-catalog"], ["products"]] });
    if (r) { setReceive(null); setView(null); }
  };

  return (
    <div>
      <PageHeader title="Bons de commande" subtitle="Commandes fournisseurs, réceptions et entrées en stock" action={manage ? <Button onClick={() => setForm({ supplierId: suppliers.data?.[0]?.id ?? "", expectedAt: "", notes: "", freight: "", freightMode: "VALUE", lines: [{ supplierProductId: "", quantity: "1", unitPrice: "" }] })}>Nouveau bon</Button> : null} />
      <StockTabs />
      {suggestions.data && suggestions.data.length > 0 ? (
        <Card title="À commander (ingrédients sous le seuil)" className="mb-4">
          <div className="grid gap-2 md:grid-cols-2">
            {suggestions.data.map((s) => <div key={s.supplier.id} className="rounded-xl surface-2 p-3"><div className="flex items-center justify-between"><p className="font-bold">{s.supplier.name}</p>{manage ? <Button size="sm" variant="secondary" onClick={() => fromSuggestion(s)}>Préparer le bon · <Money amount={s.total} /></Button> : null}</div><ul className="mt-1 text-xs text-muted">{s.lines.map((l) => <li key={l.supplierProductId}>{l.ingredient} : {fmtQty(l.stockQty, l.unit)} / seuil {fmtQty(l.stockMin, l.unit)} → {l.suggestedPacks} × {l.name}</li>)}</ul></div>)}
          </div>
        </Card>
      ) : null}
      <div className="mb-3"><Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-56!"><option value="">Tous les statuts</option>{Object.entries(PO_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
      {orders.isLoading ? <div className="flex justify-center py-10"><Spinner /></div> : (
        <Table head={["N°", "Fournisseur", "Créé le", "Livraison prévue", "Lignes", "Total", "Statut"]}>
          {orders.data?.map((po) => <Tr key={po.id} onClick={() => setView(po)}><Td className="font-mono text-xs">{po.number}</Td><Td className="font-semibold">{po.supplier.name}</Td><Td className="text-xs">{formatDateTime(po.createdAt, timezone)}</Td><Td className="text-xs">{po.expectedAt ? formatDate(po.expectedAt, timezone) : "—"}</Td><Td>{po.lines.length}</Td><Td className="font-semibold"><Money amount={po.total} /></Td><Td>{badge(po.status)}</Td></Tr>)}
          {orders.data?.length === 0 ? <Tr><Td className="py-8 text-center text-muted">Aucun bon de commande</Td></Tr> : null}
        </Table>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "Modifier le bon" : "Nouveau bon de commande"} size="lg" footer={<div className="flex items-center justify-between gap-3">{form && Number(form.freight) > 0 ? <span className="text-sm">Marchandise <Money amount={total(form)} /> · Fret <Money amount={Math.round(Number(form.freight))} /> · <span className="text-lg font-extrabold">Total rendu <Money amount={total(form) + Math.round(Number(form.freight))} /></span></span> : <span className="text-lg font-extrabold">Total <Money amount={form ? total(form) : 0} /></span>}<Button disabled={!form?.supplierId || !form.lines.some((l) => l.supplierProductId && Number(l.quantity) > 0) || missingFor(form.freightMode, formArticles(form).filter((a): a is FreightArticle => !!a)).length > 0} onClick={save}>Enregistrer le brouillon</Button></div>}>
        {form ? (() => { const arts = formArticles(form); const filled = arts.filter((a): a is FreightArticle => !!a); const freight = Math.max(0, Math.round(Number(form.freight || 0))); const shares = allocateFreight(freight, form.freightMode, filled); const shareOf = (i: number) => (arts[i] ? shares[filled.indexOf(arts[i]!)] : 0); return <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Fournisseur"><Select value={form.supplierId} disabled={!!form.id} onChange={(e) => setForm({ ...form, supplierId: e.target.value, lines: [{ supplierProductId: "", quantity: "1", unitPrice: "" }] })}><option value="">—</option>{suppliers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            <Field label="Livraison prévue"><Input type="date" value={form.expectedAt} onChange={(e) => setForm({ ...form, expectedAt: e.target.value })} /></Field>
          </div>
          <div className="space-y-2">
            {form.lines.map((l, i) => { const p = sp(l.supplierProductId); return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <Select value={l.supplierProductId} onChange={(e) => setForm({ ...form, lines: form.lines.map((x, j) => (j === i ? { ...x, supplierProductId: e.target.value, unitPrice: String(sp(e.target.value)?.lastPrice ?? "") } : x)) })} className="min-w-0 flex-1"><option value="">— article —</option>{sps.data?.map((x) => <option key={x.id} value={x.id}>{x.name}{x.ingredient ? ` → ${x.ingredient.name}` : ""}</option>)}</Select>
                <Input type="number" step="0.001" value={l.quantity} onChange={(e) => setForm({ ...form, lines: form.lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)) })} className="w-24!" placeholder="Qté" />
                <Input type="number" value={l.unitPrice} onChange={(e) => setForm({ ...form, lines: form.lines.map((x, j) => (j === i ? { ...x, unitPrice: e.target.value } : x)) })} className="w-28!" placeholder="Prix unit." />
                <span className="w-24 text-right text-sm font-semibold"><Money amount={Math.round(Number(l.quantity || 0) * Number(l.unitPrice || p?.lastPrice || 0))} /></span>
                <Button variant="ghost" size="sm" onClick={() => setForm({ ...form, lines: form.lines.filter((_, j) => j !== i) })}>✕</Button>
                {freight > 0 && arts[i] ? <p className="w-full text-right text-xs text-muted">Fret <Money amount={shareOf(i)} /> · prix de revient <span className="font-semibold"><Money amount={landedUnitPrice(arts[i]!.unitPrice, shareOf(i), arts[i]!.quantity)} /></span> l&apos;unité achetée{p?.ingredient && p.packSize > 0 ? <> (soit <Money amount={Math.round(landedUnitPrice(arts[i]!.unitPrice, shareOf(i), arts[i]!.quantity) / p.packSize)} /> / {p.ingredient.unit})</> : null}</p> : null}
              </div>
            ); })}
            <Button size="sm" variant="outline" onClick={() => setForm({ ...form, lines: [...form.lines, { supplierProductId: "", quantity: "1", unitPrice: "" }] })}>+ Ligne</Button>
            {form.supplierId && sps.data?.length === 0 ? <p className="text-sm text-muted">Ce fournisseur n&apos;a pas encore d&apos;articles : ajoutez-les dans l&apos;onglet Fournisseurs.</p> : null}
          </div>
          <FreightFields freight={form.freight} mode={form.freightMode} lines={filled} onChange={(v) => setForm({ ...form, ...v })} />
          <Field label="Notes"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>; })() : null}
      </Modal>

      <Modal open={!!view} onClose={() => setView(null)} title={view ? `${view.number} · ${view.supplier.name}` : ""} size="lg" footer={view && manage ? <div className="flex flex-wrap justify-end gap-2">
        {view.status === "DRAFT" ? <><Button variant="outline" onClick={() => { setForm({ id: view.id, supplierId: view.supplierId, expectedAt: view.expectedAt ? String(view.expectedAt).slice(0, 10) : "", notes: view.notes ?? "", freight: view.freight ? String(view.freight) : "", freightMode: view.freightMode, lines: view.lines.map((l) => ({ supplierProductId: l.supplierProductId, quantity: String(l.quantity), unitPrice: String(l.unitPrice) })) }); setView(null); }}>Modifier</Button><Button onClick={() => act(() => api.post(`/api/purchase-orders/${view.id}/send`), { success: "Bon marqué envoyé", invalidate: inv }).then(() => setView(null))}>Marquer envoyé</Button></> : null}
        {view.status === "SENT" ? <Button variant="outline" onClick={() => setFreightEdit({ po: view, freight: view.freight ? String(view.freight) : "", freightMode: view.freightMode })}>Modifier le fret</Button> : null}
        {view.status === "DRAFT" || view.status === "SENT" || view.status === "PARTIALLY_RECEIVED" ? <Button variant="accent" onClick={() => setReceive({ po: view, qty: Object.fromEntries(view.lines.map((l) => [l.id, String(l.quantity)])) })}>Réceptionner</Button> : null}
        {view.status === "DRAFT" || view.status === "SENT" ? <Button variant="danger" onClick={() => confirm("Annuler ce bon ?") && act(() => api.post(`/api/purchase-orders/${view.id}/cancel`), { success: "Bon annulé", invalidate: inv }).then(() => setView(null))}>Annuler</Button> : null}
      </div> : undefined}>
        {view ? <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-sm">{badge(view.status)}<span>Créé le {formatDateTime(view.createdAt, timezone)}</span>{view.expectedAt ? <span>· livraison prévue {formatDate(view.expectedAt, timezone)}</span> : null}{view.receivedAt ? <span>· reçu le {formatDateTime(view.receivedAt, timezone)}</span> : null}</div>
          <Table head={view.freight > 0 ? ["Article", "Ingrédient", "Commandé", "Reçu", "Prix unit.", "Fret", "Prix de revient", "Total"] : ["Article", "Ingrédient", "Commandé", "Reçu", "Prix unit.", "Total"]}>
            {view.lines.map((l) => <Tr key={l.id}><Td className="font-semibold">{l.supplierProduct.name}</Td><Td className="text-xs">{l.supplierProduct.ingredient ? `${l.supplierProduct.ingredient.name} (× ${fmtQty(l.supplierProduct.packSize)} ${l.supplierProduct.ingredient.unit})` : "—"}</Td><Td>{fmtQty(l.quantity)}</Td><Td className={l.receivedQty >= l.quantity ? "text-green-600 font-semibold" : l.receivedQty > 0 ? "text-orange-600 font-semibold" : ""}>{fmtQty(l.receivedQty)}</Td><Td><Money amount={l.unitPrice} /></Td>{view.freight > 0 ? <><Td><Money amount={l.freightShare} /></Td><Td className="font-semibold"><Money amount={l.landedUnitPrice} />{l.supplierProduct.ingredient && l.supplierProduct.packSize > 0 ? <span className="block text-xs font-normal text-muted"><Money amount={Math.round(l.landedUnitPrice / l.supplierProduct.packSize)} /> / {l.supplierProduct.ingredient.unit}</span> : null}</Td></> : null}<Td className="font-semibold"><Money amount={l.lineTotal} /></Td></Tr>)}
          </Table>
          {view.freight > 0 ? <div className="text-right"><p className="text-sm">Marchandise <Money amount={view.total} /> · Fret et frais d&apos;approche <Money amount={view.freight} /> <span className="text-muted">(réparti : {FREIGHT_MODE_LABEL[view.freightMode].toLowerCase()})</span></p><p className="text-lg font-extrabold">Total rendu <Money amount={view.landedTotal} /></p></div> : <p className="text-right text-lg font-extrabold">Total <Money amount={view.total} /></p>}
          {view.notes ? <p className="text-sm italic text-muted">{view.notes}</p> : null}
        </div> : null}
      </Modal>

      <Modal open={!!freightEdit} onClose={() => setFreightEdit(null)} title={freightEdit ? `Fret — ${freightEdit.po.number}` : ""} size="md" footer={<Button className="w-full" disabled={!!freightEdit && missingFor(freightEdit.freightMode, poArticles(freightEdit.po)).length > 0} onClick={saveFreight}>Enregistrer le fret</Button>}>
        {freightEdit ? <FreightFields freight={freightEdit.freight} mode={freightEdit.freightMode} lines={poArticles(freightEdit.po)} onChange={(v) => setFreightEdit({ ...freightEdit, ...v })} /> : null}
      </Modal>

      <Modal open={!!receive} onClose={() => setReceive(null)} title={receive ? `Réception — ${receive.po.number}` : ""} size="md" footer={<Button className="w-full" onClick={doReceive}>Valider la réception</Button>}>
        {receive ? <div className="space-y-2">
          <p className="text-sm text-muted">Indiquez les quantités réellement reçues (cumul). Les ingrédients liés entrent en stock au prix du bon{receive.po.freight > 0 ? ", majoré de leur part de fret" : ""} ; le coût moyen est recalculé.</p>
          {receive.po.lines.map((l) => <div key={l.id} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm font-semibold">{l.supplierProduct.name}<span className="block text-xs font-normal text-muted">commandé {fmtQty(l.quantity)} · déjà reçu {fmtQty(l.receivedQty)}</span></span><Input type="number" step="0.001" value={receive.qty[l.id] ?? ""} onChange={(e) => setReceive({ ...receive, qty: { ...receive.qty, [l.id]: e.target.value } })} className="w-28!" /></div>)}
        </div> : null}
      </Modal>
    </div>
  );
}
