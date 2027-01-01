"use client";

// A new cake: a photo, a short form, and how customers will see it. Also used to change one that is on the menu.
import { useEffect, useState, type ChangeEvent } from "react";
import { api, uploadPhoto } from "@/lib/api";
import { categories } from "@/lib/data";
import { useStore } from "@/lib/store";
import { bodyOf, changesOf, draftOf, EMPTY, grams, PARTS, REVIEWED, type Draft } from "../draft";
import { useBaker } from "../state";
import { Area, BackRow, Chips, Field, Ico, Loading, Photo, Price, Retry, Stepper, Switch, useWords } from "../ui";

const MAX = 5, KEPT = "co.cake"; // an unfinished new cake stays on this phone, also when the camera app pushes ours out
const kept = (): Draft => { try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEPT) ?? "{}") }; } catch { return EMPTY; } };

export function Add() {
  const { nav, products, loadProducts, back, replace, tx, run, busy, loadHome, why } = useBaker();
  const { l, showToast } = useStore();
  const old = Array.isArray(products) ? products.find((p) => p.id === nav.id) : undefined;
  const [d, setD] = useState<Draft | null>(null);
  const [step, setStep] = useState<"photo" | "form">("photo");
  const [loading, setLoading] = useState(0); // photos on their way
  useEffect(() => { if (nav.id && !old) loadProducts(); }, [nav.id, old, loadProducts]);
  useEffect(() => {
    if (d) return;
    if (!nav.id) setD(kept());
    else if (old) { setD(draftOf(old)); setStep("form"); }
  }, [d, nav.id, old]);
  useEffect(() => { if (d && !nav.id) localStorage.setItem(KEPT, JSON.stringify(d)); }, [d, nav.id]);

  if (!d) return products === "failed" ? <Retry again={loadProducts} /> : <Loading />;
  const set = (v: Partial<Draft>) => setD((x) => x && { ...x, ...v });
  const field = (k: keyof Draft) => ({ value: d[k] as string, onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [k]: e.target.value }) });

  const price = (k: "price" | "slicePrice" | "kgPrice") => ({ value: d[k], set: (v: string) => set({ [k]: v }) });

  const addPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])].slice(0, MAX - d.photos.length);
    e.target.value = ""; // the same photo can be chosen again
    setLoading(files.length);
    for (const f of files) {
      try { const ref = await uploadPhoto(f); setD((x) => x && { ...x, photos: [...x.photos, ref] }); }
      catch (err) { showToast(err instanceof DOMException ? tx("e_bad_image_type") : why(err)); }
      setLoading((n) => n - 1);
    }
    if (!d.photos.length && files.length) setStep("form");
  };
  const send = () => run(async () => {
    const body = old ? changesOf(d, old) : { ...bodyOf(d), active: true };
    if (Object.keys(body).length) await api(old ? `/provider/products/${old.id}` : "/provider/products", { method: old ? "PATCH" : "POST", body });
    if (!old) { localStorage.removeItem(KEPT); loadHome(); }
    showToast(tx(!old || REVIEWED.some((k) => k in body) ? "sent" : "saved"));
    await loadProducts();
    replace({ s: "menu" });
  });
  const pick = (camera: boolean) => <input type="file" accept="image/*" multiple={!camera} capture={camera ? "environment" : undefined} disabled={loading > 0} onChange={addPhotos} />;
  const title = tx(nav.id ? "editCake" : "newCake");

  if (step === "photo") return (
    <div className="ca-screen ba-add">
      <BackRow title={title}>{!nav.id && <small>1 / 2</small>}</BackRow>
      {d.photos.length ? <div className="ba-photos">{d.photos.map((p) => <div key={p}><Photo id={p} size={340} tall /><button aria-label={tx("photoOff")} onClick={() => set({ photos: d.photos.filter((x) => x !== p) })}><Ico n="close" size={18} w={2.6} /></button></div>)}</div>
        : <label className="ba-shoot"><span><Ico n="camera" size={44} w={1.8} /></span><b>{tx(loading ? "uploading" : "shootT")}</b><p>{tx("shootSub")}</p>{pick(true)}</label>}
      {loading > 0 && !!d.photos.length && <p className="ca-sub center" role="status">{tx("uploading")}</p>}
      {d.photos.length < MAX && <div className="ba-acts"><label className="ca-btn soft"><Ico n="image" size={20} w={2.2} />{tx("gallery")}{pick(false)}</label><label className={`ca-btn ${d.photos.length ? "soft" : ""}`}><Ico n="camera" size={20} w={2.2} />{tx("camera")}{pick(true)}</label></div>}
      {!!d.photos.length && <button className="ca-btn" disabled={loading > 0} onClick={() => setStep("form")}>{tx("next")}</button>}
    </div>
  );

  return (
    <div className="ca-screen ba-add">
      <BackRow title={title} onBack={nav.id ? back : () => setStep("photo")}>{!nav.id && <small>2 / 2</small>}</BackRow>
      <Preview d={d} photos={() => setStep("photo")} />
      <Field label={tx("name")} maxLength={120} {...field("uz")} />
      <div className="ba-two"><Price label={tx("price")} {...price("price")} /><Field label={tx("weightT")} placeholder={tx("weightHint")} {...field("weight")} /></div>
      <h2 className="ba-label">{tx("contains")}</h2>
      <Chips all={PARTS.map((p) => ({ id: p.id, name: tx(p.text) }))} on={(id) => d.contains.includes(id)} flip={(id) => set({ contains: d.contains.includes(id) ? d.contains.filter((x) => x !== id) : [...d.contains, id] })} />
      <Area label={tx("alsoIn")} placeholder={tx("alsoHint")} maxLength={1400} {...field("also")} />
      {d.toOrder && d.whole && <div className="ca-headrow ba-line"><span><b>{tx("limitQ")}</b><small>{tx("limitAdd")}</small></span><Stepper value={d.limit} label={d.limit || tx("noLimit")} min={0} max={500} less={() => set({ limit: d.limit - 1 })} more={() => set({ limit: d.limit + 1 })} /></div>}

      <details className="ba-more">
        <summary>{tx("more")}</summary>
        <h2 className="ba-label">{tx("kind")}</h2>
        <Chips all={categories.map((c) => ({ id: c.id, name: l(c.name) }))} on={(id) => d.category === id} flip={(category) => set({ category, toOrder: category === "cakes" })} />
        <h2 className="ba-label">{tx("howMade")}</h2>
        <Chips all={[{ id: "order", name: tx("toOrder") }, { id: "ready", name: tx("readyMade") }]} on={(id) => d.toOrder === (id === "order")} flip={(id) => set({ toOrder: id === "order" })} />
        <div className="ca-headrow ba-line"><b>{tx("sellWhole")}</b><Switch on={d.whole} label={tx("sellWhole")} flip={() => set({ whole: !d.whole })} /></div>
        <div className="ca-headrow ba-line"><b>{tx("sellSlices")}</b><Switch on={d.slices} label={tx("sellSlices")} flip={() => set({ slices: !d.slices })} /></div>
        {d.slices && <div className="ba-two"><Price label={tx("slicePrice")} {...price("slicePrice")} /><Field label={tx("slicesN")} inputMode="numeric" {...field("portions")} /></div>}
        <div className="ca-headrow ba-line"><b>{tx("sellKg")}</b><Switch on={d.byKg} label={tx("sellKg")} flip={() => set({ byKg: !d.byKg })} /></div>
        {d.byKg && <Price label={tx("kgPrice")} {...price("kgPrice")} />}
        <Field label={tx("shelf")} inputMode="numeric" {...field("shelf")} />
        <Area label={tx("about1")} placeholder={tx("aboutHint")} maxLength={2000} {...field("about")} />
        <div className="ba-two"><Field label={tx("nameRu")} maxLength={120} {...field("ru")} /><Field label={tx("nameEn")} maxLength={120} {...field("en")} /></div>
        <Area label={tx("inRu")} maxLength={1400} {...field("alsoRu")} />
        <Area label={tx("aboutRu")} maxLength={2000} {...field("aboutRu")} />
        <h2 className="ba-label">{tx("nutrition")}</h2>
        <div className="ba-two">{(["kcal", "protein", "fat", "carbs"] as const).map((k) => <Field key={k} label={tx(k)} inputMode="decimal" {...field(k)} />)}</div>
      </details>
      <button className="ca-btn" disabled={busy || loading > 0} onClick={send}>{tx(nav.id ? "save" : "sendIt")}</button>
    </div>
  );
}

/** The cake as customers will see it, while the form is being filled in. */
function Preview({ d, photos }: { d: Draft; photos: () => void }) {
  const { tx, home } = useBaker();
  const { sum, weight } = useWords();
  const g = grams(d.weight);
  return (
    <div className="ba-preview">
      <button aria-label={tx("photoMore")} onClick={photos}><Photo id={d.photos[0]} size={300} tall /><em>{d.photos.length} / {MAX}</em></button>
      <div><small>{tx("preview")}</small><b>{d.uz.trim() || tx("newCake")}</b><span>{[home?.bakery.name, g && weight(g)].filter(Boolean).join(" · ")}</span><span className={d.toOrder ? "later" : "now"}>{tx(d.toOrder ? "fromTomorrow" : "inFridgeNow")}</span><strong>{d.price && sum(Number(d.price))}</strong></div>
    </div>
  );
}
