// ═══════════════════════════════════════════════════════════
// 🛒 ตะกร้า VCANBuy — เครื่องมือเสริมบนหน้า www.vcanbuy.com/cart.php
// โหลดผ่านปุ่ม bookmark (bookmarklet) ที่ติดตั้งจากแอป analytics (ตะกร้า › 🔖 ปุ่ม VCANBuy)
//
//   📋 แผน      อ่านแผนที่แอปส่งมา (config/vcbPlan) → จับคู่สีกับแถวในตะกร้า (จำไว้ที่ config/vcbMap)
//               → กรอกจำนวน + ติ๊กเลือกให้ · เทียบตะกร้ากับแผน (ตรง / จำนวนต่าง / ไม่มีในตะกร้า)
//   🧰 เครื่องมือ ค้นหา/กรองแถว · ติ๊กหลายแถว · ตั้งจำนวนหลายแถวพร้อมกัน · กระโดดไปแต่ละร้าน
//   ฿ สรุป      ยอดที่ติ๊กเป็นหยวนและบาท (เรทตั้งเอง) แยกร้าน · คัดลอกไปวางในชีต
//
// เปลี่ยนจำนวน/ติ๊ก ด้วยตัวจัดการของหน้าเว็บเอง (trigger input/change) — เว็บบันทึกตะกร้าเองเหมือนคนกด
// ไม่กดปุ่ม "สั่งซื้อ" ให้ — คนกดเองหลังตรวจแล้ว
// ═══════════════════════════════════════════════════════════
(function(){
  const DB = 'https://lamsang-analytics-default-rtdb.asia-southeast1.firebasedatabase.app';
  if(!/(^|\.)vcanbuy\.com$/.test(location.hostname)){
    alert('กดปุ่มนี้ขณะเปิดหน้าตะกร้า www.vcanbuy.com/cart.php (ล็อกอินแล้ว)');
    return;
  }
  if(!/cart\.php/.test(location.pathname)){
    if(confirm('ปุ่มนี้ใช้ในหน้าตะกร้า — ไปหน้าตะกร้าเลยไหม?')) location.href = '/cart.php';
    return;
  }
  if(window.__vcbCart){ window.__vcbCart.show(); return; }

  const jq = window.jQuery;
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (n,d=0) => Number(n||0).toLocaleString('th-TH',{minimumFractionDigits:d,maximumFractionDigits:d});
  const fkey = k => encodeURIComponent(String(k)).replace(/\./g,'%2E');
  const ago = t => { const m=Math.round((Date.now()-t)/60000); return m<1?'เมื่อกี้':m<60?`${m} นาทีที่แล้ว`:m<1440?`${Math.round(m/60)} ชม.ที่แล้ว`:`${Math.round(m/1440)} วันที่แล้ว`; };

  // สเปกต้นฉบับของร้านจีน — ตัวเดียวกับ specKey() ใน ExportVcanbuy (ต้องตรงกัน ไม่งั้นหาความจำไม่เจอ)
  // "21046-米白21046-เมตรขาว,105cm" → "21046-米白|105cm"
  function specKey(spec){
    return String(spec||'').split(/[,，]/).map(part=>{
      const p = part.replace(/[\u0e00-\u0e7f\u00c0-\u024f]/g,'').trim();
      const cjk = [...p.matchAll(/[\u4e00-\u9fff]/g)];
      if(cjk.length){ const last = cjk[cjk.length-1]; return p.slice(0,last.index+1).replace(/\s+/g,''); }
      return p.toLowerCase().replace(/\s+/g,'');
    }).filter(Boolean).join('|');
  }

  async function fbGet(path){
    const r = await fetch(`${DB}/config/${path}.json`, {cache:'no-store'});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return r.json();
  }
  async function fbPatch(path, obj){
    const r = await fetch(`${DB}/config/${path}.json`, {method:'PATCH', body:JSON.stringify(obj)});
    if(!r.ok) throw new Error('HTTP '+r.status);
  }

  // ── อ่านแถวในตะกร้า ─────────────────────────────────────
  function readLines(){
    let cbs = [...document.querySelectorAll('input.checkline, input.mcheckline')];
    const vis = cbs.filter(cb=>cb.offsetParent!==null);
    if(vis.length) cbs = vis;
    return cbs.map(cb=>{
      const bid = cb.value;
      const itemId = (cb.getAttribute('alt')||'').replace(/^itemId-/,'');
      const row = cb.closest('.row') || cb.parentElement.parentElement;
      const qtyEl = document.getElementById('qty-'+bid) || row.querySelector('input[type=number]');
      const price = parseFloat((document.getElementById('unit_price-'+bid)||{}).value)||0;
      const seller = cb.getAttribute('title') || (document.getElementById('sellerName-'+bid)||{}).value || '';
      const txt = row.innerText || '';
      const color = ((txt.match(/สี:\s*([^\n]+)/)||txt.match(/颜色:\s*([^\n]+)/)||[])[1]||'').trim();
      const size  = ((txt.match(/ขนาด:\s*([^\n]+)/)||txt.match(/规格:\s*([^\n]+)/)||[])[1]||'').trim();
      const zc = ((txt.match(/颜色:\s*([^\n]+)/)||[])[1]||color).trim();
      const zs = ((txt.match(/规格:\s*([^\n]+)/)||[])[1]||size).trim();
      const im = row.querySelector('img.box_image_path, img');
      const img = im ? (((im.getAttribute('onclick')||'').match(/'(https?:[^']+)'/)||[])[1] || im.src || '') : '';
      const pcb = itemId ? document.querySelector(`.checkproduct[value="${CSS.escape(itemId)}"], .mcheckproduct[value="${CSS.escape(itemId)}"]`) : null;
      const prow = pcb ? pcb.closest('.row') : null;
      const title = prow ? (prow.innerText||'').trim().split('\n')[0].trim() : '';
      return {
        bid, itemId, seller, title, color, size, price, cb, qtyEl, row, prow, img,
        text: (txt+' '+title+' '+seller).toLowerCase(),
        sig: `${itemId}|${color}|${size}`,
        linkKeys: [...new Set([specKey(zs?zc+','+zs:zc), specKey(zc)])].map(k=>`${itemId}|${k}`),
        link: null,
        get qty(){ return parseInt(qtyEl && qtyEl.value)||0; },
        get on(){ return !!cb.checked; },
      };
    });
  }
  let LINES = readLines();
  const bySig = () => Object.fromEntries(LINES.map(L=>[L.sig,L]));
  const products = () => {
    const m = new Map();
    LINES.forEach(L=>{ if(!m.has(L.itemId)) m.set(L.itemId,{itemId:L.itemId,title:L.title,seller:L.seller,lines:[]}); m.get(L.itemId).lines.push(L); });
    return [...m.values()];
  };

  // ── สั่งงานแถว (ผ่านตัวจัดการของหน้าเว็บ) ─────────────────
  function fire(el, type){
    if(jq) jq(el).trigger(type);
    else el.dispatchEvent(new Event(type,{bubbles:true}));
  }
  function setQty(L, n){
    n = Math.max(1, Math.round(Number(n)||0));
    if(!L.qtyEl || L.qty===n) return false;
    L.qtyEl.value = n;
    fire(L.qtyEl, 'input');           // หน้าเว็บส่ง /ws/updatetocart.php เอง
    return true;
  }
  function setOn(L, on){
    if(L.cb.checked===!!on) return false;
    L.cb.checked = !!on;
    fire(L.cb, 'change');
    return true;
  }
  function recount(){ try{ if(typeof window.countitem==='function') window.countitem(); }catch(e){} }

  // ── จับคู่สี/ไซส์ ────────────────────────────────────────
  const COLOR_WORDS = [
    ['น้ำตาลเข้ม',['深棕','深咖','dark brown','darkbrown']], ['น้ำตาลอ่อน',['浅棕','浅咖','light brown']],
    ['น้ำตาล',['棕','brown','咖']], ['กาแฟ',['咖啡','coffee']], ['ครีม',['米色','米白','cream','beige']],
    ['กากี',['卡其','khaki']], ['เทา',['灰','gray','grey']], ['หมอก',['深灰','灰']], ['คาราเมล',['焦糖','caramel']],
    ['ชานม',['奶茶','milk tea']], ['ดำ',['黑','black']], ['ขาว',['白','white']], ['แดง',['红','red']],
    ['น้ำเงิน',['蓝','blue']], ['กรม',['藏青','navy']], ['เขียว',['绿','green']], ['ชมพู',['粉','pink']],
    ['เหลือง',['黄','yellow']], ['ม่วง',['紫','purple']], ['ส้ม',['橙','orange']], ['เงิน',['银','silver']],
    ['ทอง',['金','gold']], ['ไวน์',['酒红','wine']], ['ขมิ้น',['姜黄','turmeric']], ['ช็อก',['巧克力','chocolate']],
  ];
  function score(pl, L){
    const lt = (L.color+' '+L.size).toLowerCase();
    const pc = (pl.c||'').toLowerCase().trim();
    let s = 0;
    if(pc && lt.includes(pc)) s += 5;
    COLOR_WORDS.forEach(([th,alts])=>{
      if(!pc.includes(th)) return;
      if(lt.includes(th)) s += 2;
      if(alts.some(a=>lt.includes(a))) s += 2;
      // คำสีที่ขึ้นต้นคำเอง (白色 ชนะ 米白色 · White ชนะ MeterWhite)
      if(alts.some(a=>new RegExp(`(^|[^a-z\u4e00-\u9fff])${a}`).test(lt))) s += 1;
    });
    if(pl.s){
      const sz = String(pl.s).toUpperCase().replace(/\s+/g,'');
      const ls = L.size.toUpperCase().replace(/\s+/g,'');
      if(new RegExp(`(^|[^A-Z])${sz.replace(/[^A-Z0-9]/g,'')}([^A-Z]|$)`).test(ls)) s += 4;
      else s -= 3;
    }
    return s;
  }
  function suggest(pl, itemId){
    const cands = LINES.filter(L=>L.itemId===itemId).map(L=>({L,s:score(pl,L)})).sort((a,b)=>b.s-a.s);
    if(!cands.length || cands[0].s<=0) return null;
    if(cands[1] && cands[1].s===cands[0].s) return null;   // เสมอ = ไม่เดา
    return cands[0].L;
  }

  // ── สถานะ ───────────────────────────────────────────────
  let PLAN = null, MAP = {};          // MAP: fkey(planKey) → sig
  let LINKS = {};                     // ความจำของ ExportVcanbuy: fkey("รหัส1688|สเปก") → {sku,name}
  function applyLinks(){
    LINES.forEach(L=>{ L.link = null; for(const k of L.linkKeys){ const v = LINKS[fkey(k)]; if(v&&v.sku){ L.link = v; break; } } });
  }
  const linkedLine = sku => LINES.find(L=>L.link && L.link.sku===sku) || null;
  const pick = {};                    // planKey → sig ที่เลือกในรอบนี้ (ยังไม่บันทึก)
  const prodPick = {};                // parentSku → itemId
  let rate = parseFloat(localStorage.getItem('vcbRate')) || 5;
  let tab = 'plan', query = '';

  function planGroups(){
    const g = new Map();
    (PLAN&&PLAN.lines||[]).forEach(pl=>{ if(!g.has(pl.p)) g.set(pl.p,{p:pl.p,t:pl.t,lines:[]}); g.get(pl.p).lines.push(pl); });
    return [...g.values()];
  }
  function groupProduct(g){
    if(prodPick[g.p]!==undefined) return prodPick[g.p];
    const sigs = bySig();
    for(const pl of g.lines){
      const sig = pick[pl.k] || MAP[fkey(pl.k)];
      if(sig && sigs[sig]) return sigs[sig].itemId;
      if(sig) { const id = sig.split('|')[0]; if(LINES.some(L=>L.itemId===id)) return id; }
    }
    for(const pl of g.lines){ const L = linkedLine(pl.k); if(L) return L.itemId; }
    return autoProduct(g);
  }
  // หาสินค้าในตะกร้าให้เองจากชื่อสี/ไซส์ — ต้องเจอครบทุกบรรทัดของรุ่น และชนะขาดตัวอื่น (เสมอ = ไม่เดา)
  // ข้ามสินค้าที่มีแถวรู้จักแล้วว่าเป็น SKU ของรุ่นอื่น
  let autoProd = {};
  function autoProduct(g){
    if(g.p in autoProd) return autoProd[g.p];
    const mine = new Set(g.lines.map(pl=>pl.k));
    const scored = products()
      .filter(P=>!P.lines.some(L=>L.link && !mine.has(L.link.sku)))
      .map(P=>{
        let tot = 0, hit = 0;
        g.lines.forEach(pl=>{ const b = Math.max(0, ...P.lines.map(L=>score(pl,L))); if(b>0){ tot += b; hit++; } });
        return {P, tot, hit};
      })
      .filter(x=>x.hit===g.lines.length)
      .sort((a,b)=>b.tot-a.tot);
    const id = scored.length && !(scored[1] && scored[1].tot===scored[0].tot) ? scored[0].P.itemId : '';
    return (autoProd[g.p] = id);
  }
  const isAutoProduct = g => prodPick[g.p]===undefined && autoProd[g.p] && groupProduct(g)===autoProd[g.p];
  // แถวในตะกร้าของแผนแต่ละบรรทัด + ที่มา (saved/picked/suggest)
  function resolve(pl, itemId){
    const sigs = bySig();
    if(pick[pl.k]!==undefined) return {L: sigs[pick[pl.k]]||null, src: pick[pl.k]?'picked':'none'};
    const saved = MAP[fkey(pl.k)];
    const sameProd = saved && (!itemId || saved.split('|')[0]===itemId);
    if(sameProd){
      if(sigs[saved]) return {L: sigs[saved], src:'saved'};
      return {L:null, src:'gone', saved};
    }
    const ln = linkedLine(pl.k);
    if(ln && (!itemId || ln.itemId===itemId)) return {L:ln, src:'linked'};
    if(itemId){ const s = suggest(pl, itemId); if(s) return {L:s, src:'suggest'}; }
    return {L:null, src:'none'};
  }
  function status(pl, r){
    if(r.src==='gone') return {cls:'bad', txt:'ไม่มีในตะกร้าแล้ว'};
    if(!r.L) return {cls:'off', txt:'ยังไม่จับคู่'};
    const tag = r.src==='suggest' ? ' · เดา' : '';
    if(!r.L.on) return {cls:'warn', txt:`ยังไม่ติ๊ก · ตะกร้า ${fmt(r.L.qty)}${tag}`};
    if(r.L.qty!==pl.q) return {cls:'warn', txt:`ตะกร้า ${fmt(r.L.qty)} ≠ ${fmt(pl.q)}${tag}`};
    return {cls:'ok', txt:'✓ ตรงแผน'+tag};
  }

  // ── UI ──────────────────────────────────────────────────
  const box = document.createElement('div');
  box.id = 'vcb-cart';
  box.innerHTML = `<style>
    #vcb-cart{position:fixed;top:0;right:0;bottom:0;width:min(460px,100vw);z-index:2147483646;background:#fffaf4;color:#3b2a1e;
      box-shadow:-10px 0 40px rgba(0,0,0,.18);display:flex;flex-direction:column;font:14px/1.5 'Anuphan','Noto Sans Thai',system-ui,-apple-system,sans-serif}
    #vcb-cart.min{top:auto;bottom:16px;right:16px;width:auto;border-radius:22px;box-shadow:0 6px 24px rgba(0,0,0,.25)}
    #vcb-cart.min .vc-body,#vcb-cart.min .vc-tabs,#vcb-cart.min .vc-ft,#vcb-cart.min .vc-hd .vc-hbtn{display:none}
    #vcb-cart.min .vc-hd{border:0;cursor:pointer;padding:10px 16px}
    #vcb-cart *{box-sizing:border-box}
    #vcb-cart .vc-hd{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid #f0dcc6;font-weight:800;font-size:16px}
    #vcb-cart .vc-hd .sp{flex:1}
    #vcb-cart button{font:inherit;border:0;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:700;background:#f6e7d6;color:#7a4b24}
    #vcb-cart button:hover{filter:brightness(.96)}
    #vcb-cart button:disabled{opacity:.5;cursor:default}
    #vcb-cart .go{background:#e8833a;color:#fff}
    #vcb-cart .vc-hbtn{background:none;padding:2px 6px;font-size:18px;color:#9a7b62}
    #vcb-cart .vc-tabs{display:flex;gap:4px;padding:8px 12px 0;border-bottom:1px solid #f0dcc6}
    #vcb-cart .vc-tabs button{background:none;border-radius:8px 8px 0 0;color:#9a7b62;padding:6px 12px}
    #vcb-cart .vc-tabs button.on{background:#f6e7d6;color:#7a4b24}
    #vcb-cart .vc-body{flex:1;overflow:auto;padding:12px 14px}
    #vcb-cart .vc-ft{padding:10px 14px;border-top:1px solid #f0dcc6;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
    #vcb-cart .muted{color:#9a7b62;font-size:12px}
    #vcb-cart .card{background:#fff;border:1px solid #f0dcc6;border-radius:12px;padding:10px 12px;margin-bottom:10px}
    #vcb-cart .gt{font-weight:800;font-size:14px;margin-bottom:6px}
    #vcb-cart select,#vcb-cart input[type=number],#vcb-cart input[type=text],#vcb-cart input[type=search]{font:inherit;font-size:13px;border:1px solid #e9cfb3;border-radius:7px;padding:4px 6px;background:#fff;color:#3b2a1e;max-width:100%}
    #vcb-cart .pl{display:grid;grid-template-columns:1fr auto;gap:2px 8px;padding:6px 0;border-top:1px dashed #f0dcc6;align-items:center}
    #vcb-cart .pl select{width:100%}
    #vcb-cart .q{font-weight:800;font-family:ui-monospace,Menlo,monospace;text-align:right}
    #vcb-cart .chip{display:inline-block;border-radius:7px;padding:0 7px;font-size:11px;font-weight:800;white-space:nowrap}
    #vcb-cart .chip.ok{background:#dcf5e6;color:#17803d}#vcb-cart .chip.warn{background:#fdecc8;color:#a15c07}
    #vcb-cart .chip.bad{background:#fde0e0;color:#c02626}#vcb-cart .chip.off{background:#eee;color:#777}
    #vcb-cart .sum{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
    #vcb-cart table{width:100%;border-collapse:collapse;font-size:13px}
    #vcb-cart td,#vcb-cart th{padding:4px 6px;border-bottom:1px solid #f3e4d3;text-align:left}
    #vcb-cart td.n,#vcb-cart th.n{text-align:right;font-family:ui-monospace,Menlo,monospace}
    #vcb-cart .row2{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0}
    #vcb-cart a.shop{color:#7a4b24;text-decoration:none;cursor:pointer}
    #vcb-cart a.shop:hover{text-decoration:underline}
    #vcb-cart .msg{flex:1;font-size:12px;color:#9a7b62}
    #vcb-cart .pp-btn{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:#fff7ee;border:1px dashed #e9cfb3;padding:6px 8px;font-weight:600}
    #vcb-cart .pp-btn img,#vcb-cart .pp-grid img,#vcb-cart .ln img{object-fit:cover;border-radius:8px;background:#f3e4d3;display:block}
    #vcb-cart .pp-btn img{width:44px;height:44px}
    #vcb-cart .pp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:6px;margin:6px 0;max-height:340px;overflow:auto;padding:2px}
    #vcb-cart .pp-grid button{background:#fff;border:2px solid #f0dcc6;padding:4px;font-weight:600;font-size:11px;line-height:1.3;color:#7a4b24;text-align:center}
    #vcb-cart .pp-grid button.on{border-color:#e8833a;background:#fff1e3}
    #vcb-cart .pp-grid img{width:100%;aspect-ratio:1;margin-bottom:3px}
    #vcb-cart .lns{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
    #vcb-cart .ln{width:76px;background:#fff;border:2px solid #f0dcc6;padding:3px;font-size:11px;line-height:1.25;font-weight:600;color:#5b3a22;text-align:center}
    #vcb-cart .ln img{width:100%;aspect-ratio:1;margin-bottom:2px}
    #vcb-cart .ln.on{border-color:#e8833a;background:#fff1e3;box-shadow:0 0 0 2px #fbd3ad}
    #vcb-cart .ln.none{display:flex;align-items:center;justify-content:center;min-height:60px;color:#9a7b62}
    #vcb-cart .ln .lk{color:#17803d}
    .vcb-hide{display:none!important}
    .vcb-flash{outline:3px solid #e8833a!important;outline-offset:2px;transition:outline .3s}
  </style>
  <div class="vc-hd"><span>🛒</span><span class="vc-title">ตะกร้า VCANBuy</span><span class="sp"></span>
    <button class="vc-hbtn" data-act="min" title="ย่อ">▁</button><button class="vc-hbtn" data-act="close" title="ปิด">✕</button></div>
  <div class="vc-tabs"><button data-tab="plan">📋 แผน</button><button data-tab="tools">🧰 เครื่องมือ</button><button data-tab="sum">฿ สรุป</button></div>
  <div class="vc-body"></div>
  <div class="vc-ft"></div>`;
  document.body.appendChild(box);
  const pad = document.createElement('style');
  pad.textContent = '@media (min-width:1000px){html.vcb-open body{margin-right:460px!important}}';
  document.head.appendChild(pad);
  document.documentElement.classList.add('vcb-open');
  const body = box.querySelector('.vc-body'), ft = box.querySelector('.vc-ft');
  let busy = false;
  const setMsg = t => { const m = ft.querySelector('.msg'); if(m) m.textContent = t; };

  function renderTabs(){ box.querySelectorAll('.vc-tabs button').forEach(b=>b.classList.toggle('on', b.dataset.tab===tab)); }
  function render(){
    renderTabs();
    if(tab==='plan') renderPlan();
    else if(tab==='tools') renderTools();
    else renderSum();
  }

  // ── 📋 แผน ──
  // ชื่อสีแบบสั้นอ่านง่าย: ใช้ส่วนภาษาไทยถ้ามี ("黑色สีดำ" → "สีดำ") ไม่งั้นใช้ภาษาจีน
  function shortColor(c){
    const th = (String(c).match(/[\u0e00-\u0e7f][\u0e00-\u0e7f\s]*/g)||[]).join(' ').trim();
    if(th) return th;
    const zh = (String(c).match(/[\u4e00-\u9fff]+/g)||[]).join('');
    return zh || String(c).slice(0,14);
  }
  const imgTag = (u, alt='') => u ? `<img src="${esc(u)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer">` : `<div style="aspect-ratio:1;background:#f3e4d3;border-radius:8px"></div>`;
  let openPP = null;                  // parentSku ที่กำลังเปิดตัวเลือกสินค้า
  let ppFilter = '';
  function productPicker(g, itemId){
    const P = products().find(x=>x.itemId===itemId);
    const known = P && P.lines.find(L=>L.link);
    const btn = `<button class="pp-btn" data-open-pp="${esc(g.p)}">${P?imgTag(P.lines[0].img):''}
      <span style="flex:1">${P&&isAutoProduct(g)?'<span class="chip warn">เดา</span> ':''}${P?`${esc(P.seller)} · ${P.lines.length} แถว${known?` <span class="lk" style="color:#17803d">= ${esc(known.link.name.split(' · ')[0])}</span>`:''}`:'— กดเพื่อเลือกสินค้าในตะกร้า —'}</span><span>${openPP===g.p?'▴':'▾'}</span></button>`;
    if(openPP!==g.p) return btn;
    const q = ppFilter.toLowerCase();
    const list = products().filter(x=>!q || (x.seller+' '+x.title+' '+x.lines.map(L=>L.color+' '+(L.link?L.link.name:'')).join(' ')).toLowerCase().includes(q));
    return btn + `<input type="search" data-ppf placeholder="กรองชื่อร้าน / รหัส / สี" value="${esc(ppFilter)}" style="width:100%;margin-top:6px">
      <div class="pp-grid">${list.map(x=>{ const k = x.lines.find(L=>L.link);
        return `<button data-pick-prod="${esc(x.itemId)}" data-pp="${esc(g.p)}" class="${x.itemId===itemId?'on':''}" title="${esc(x.title)}">${imgTag(x.lines[0].img)}${x.lines.length} แถว · ${esc(x.seller.slice(0,8))}${k?`<br><span style="color:#17803d">${esc(k.link.name.split(' · ')[0])}</span>`:''}</button>`; }).join('')||'<span class="muted">ไม่พบ</span>'}</div>`;
  }
  function linePicker(pl, plines, r){
    if(!plines.length) return '';
    return `<div class="lns">${plines.map(L=>`<button class="ln${r.L&&r.L.sig===L.sig?' on':''}" data-pick-line="${esc(L.sig)}" data-pk="${esc(pl.k)}" title="${esc(L.color+' · '+L.size)}">
        ${imgTag(L.img)}${esc(shortColor(L.color))}${L.size?`<br><span class="muted">${esc(L.size)}</span>`:''}<br>${fmt(L.qty)} ชิ้น${L.on?' ✓':''}${L.link?`<br><span class="lk">${esc(L.link.name.split(' · ')[1]||'')}</span>`:''}</button>`).join('')}
      <button class="ln none${r.L?'':' on'}" data-pick-line="" data-pk="${esc(pl.k)}">✕ ไม่มี</button></div>`;
  }
  function renderPlan(){
    if(!PLAN){
      body.innerHTML = `<div class="card">ยังไม่มีแผนที่ส่งมาจากแอป<br><span class="muted">ในแอป analytics เปิดตะกร้า (หรือแท็บประวัติ) แล้วกด “🛒 ส่งไป VCANBuy” จากนั้นกดปุ่มนี้อีกครั้ง หรือกด “โหลดแผนใหม่”</span></div>`;
      ft.innerHTML = `<span class="msg"></span><button data-act="reload">↻ โหลดแผนใหม่</button>`;
      return;
    }
    const groups = planGroups();
    let ok=0, warn=0, miss=0, todo=0;
    const usedBids = new Set();
    let html = `<div class="muted" style="margin-bottom:8px">แผน: <b style="color:#3b2a1e">${esc(PLAN.name||'')}</b> · ส่งมา${esc(ago(PLAN.at))} · ${PLAN.lines.length} รายการ · ${fmt(PLAN.lines.reduce((s,l)=>s+l.q,0))} ชิ้น</div>`;
    let cards = '';
    groups.forEach(g=>{
      const itemId = groupProduct(g);
      const plines = LINES.filter(L=>L.itemId===itemId);
      let rows = '';
      g.lines.forEach(pl=>{
        const r = resolve(pl, itemId);
        if(r.L){ usedBids.add(r.L.bid); if(r.src==='suggest') todo++; }
        const st = status(pl, r);
        if(st.cls==='ok') ok++; else if(st.cls==='warn') warn++; else miss++;
        const vcbBaht = r.L ? r.L.price*rate : 0;
        rows += `<div class="pl">
          <div><b>${esc(pl.c||'-')}${pl.s?' · '+esc(pl.s):''}</b> <span class="chip ${st.cls}">${esc(st.txt)}</span>
            ${pl.b||vcbBaht?`<div class="muted">${pl.b?`ทุนในแอป ฿${fmt(pl.b,1)}`:''}${pl.b&&vcbBaht?' · ':''}${vcbBaht?`VCB ¥${fmt(r.L.price,2)} ≈ ฿${fmt(vcbBaht,1)}`:''}${pl.b&&vcbBaht&&Math.abs(vcbBaht-pl.b)/pl.b>.15?` <b style="color:#c02626">(${vcbBaht>pl.b?'แพงกว่า':'ถูกกว่า'})</b>`:''}</div>`:''}</div>
          <div class="q">${fmt(pl.q)}</div>
          <div style="grid-column:1/3">${r.src==='gone'?`<div class="muted" style="color:#c02626">แถวที่เคยจับคู่ (${esc(r.saved.split('|').slice(1).join(' · '))}) ไม่อยู่ในตะกร้า — ต้องกดใส่ตะกร้าจากหน้า 1688/VCANBuy ก่อน หรือเลือกแถวใหม่</div>`:''}
            ${linePicker(pl, plines, r)}</div>
        </div>`;
      });
      cards += `<div class="card"><div class="gt">${esc(g.t||g.p)}</div>
        ${productPicker(g, itemId)}${rows}</div>`;
    });
    const extra = LINES.filter(L=>L.on && !usedBids.has(L.bid));
    html += `<div class="sum"><span class="chip ok">✓ ตรง ${ok}</span><span class="chip warn">≠ ต้องแก้ ${warn}</span><span class="chip bad">✗ ไม่มี/ยังไม่จับคู่ ${miss}</span>${todo?`<span class="chip off">เดาให้ ${todo} — ตรวจก่อน</span>`:''}</div>`;
    if(extra.length) html += `<div class="card" style="border-color:#f5c58f">⚠️ มี <b>${extra.length}</b> แถวที่ติ๊กอยู่แต่ไม่อยู่ในแผน <button data-act="untick-extra" style="margin-left:6px">เอาติ๊กออก</button>
      <div class="muted">${extra.slice(0,6).map(L=>esc(`${L.seller} · ${L.color} · ${L.qty}`)).join('<br>')}${extra.length>6?'<br>…':''}</div></div>`;
    body.innerHTML = html + cards;
    const n = PLAN.lines.filter(pl=>resolve(pl, groupProduct(planGroups().find(g=>g.p===pl.p))).L).length;
    ft.innerHTML = `<span class="msg"></span><button data-act="reload" title="โหลดแผนจากแอปอีกครั้ง">↻</button>
      <label class="muted" style="display:flex;gap:4px;align-items:center"><input type="checkbox" id="vc-only" checked> ติ๊กเฉพาะแผน</label>
      <button class="go" data-act="apply" ${n?'':'disabled'}>กรอกจำนวน + ติ๊ก (${n})</button>`;
  }

  async function applyPlan(){
    if(busy) return; busy = true;
    const only = (box.querySelector('#vc-only')||{}).checked;
    const save = {}, targets = [];
    planGroups().forEach(g=>{
      const itemId = groupProduct(g);
      g.lines.forEach(pl=>{
        const r = resolve(pl, itemId);
        if(pick[pl.k]!==undefined) save[fkey(pl.k)] = pick[pl.k] || null;
        if(!r.L) return;
        if(r.src!=='saved') save[fkey(pl.k)] = r.L.sig;
        targets.push([r.L, pl.q]);
      });
    });
    const keep = new Set(targets.map(([L])=>L.bid));
    let changed = 0, i = 0;
    for(const [L,q] of targets){
      setMsg(`กำลังกรอก ${++i}/${targets.length}…`);
      if(setQty(L,q)){ changed++; await sleep(250); }
      if(setOn(L,true)) await sleep(60);
    }
    if(only) LINES.forEach(L=>{ if(!keep.has(L.bid)) setOn(L,false); });
    recount();
    try{ if(Object.keys(save).length) await fbPatch('vcbMap', save); Object.assign(MAP, save); Object.keys(save).forEach(k=>{ if(save[k]===null) delete MAP[k]; }); }
    catch(e){ alert('บันทึกการจับคู่ไม่สำเร็จ ('+e.message+') — จำนวนในตะกร้ากรอกแล้ว แต่ครั้งหน้าต้องจับคู่ใหม่'); }
    Object.keys(pick).forEach(k=>delete pick[k]);
    busy = false;
    await sleep(400);
    render();
    setMsg(`กรอกแล้ว ${targets.length} แถว (เปลี่ยนจำนวน ${changed}) — ตรวจยอดแล้วกด “สั่งซื้อ” ของเว็บเอง`);
  }

  // ── 🧰 เครื่องมือ ──
  // คำค้นภาษาไทยของสีค้นเจอชื่อจีน/อังกฤษด้วย (ดำ → 黑 / black)
  const wordAlts = w => { const e = COLOR_WORDS.find(([th])=>th===w); return e ? [w, ...e[1]] : [w]; };
  function matchQ(L){ return !query || query.toLowerCase().split(/\s+/).filter(Boolean).every(w=>wordAlts(w).some(a=>L.text.includes(a))); }
  function applyFilter(){
    const vis = new Set();
    LINES.forEach(L=>{ const m = matchQ(L); L.row.classList.toggle('vcb-hide', !m); if(m) vis.add(L.itemId); });
    LINES.forEach(L=>{ if(L.prow) L.prow.classList.toggle('vcb-hide', !vis.has(L.itemId)); });
  }
  function shops(){
    const m = new Map();
    LINES.forEach(L=>{
      if(!m.has(L.seller)) m.set(L.seller,{seller:L.seller,n:0,on:0,pcs:0,yuan:0,first:L});
      const s = m.get(L.seller); s.n++;
      if(L.on){ s.on++; s.pcs+=L.qty; s.yuan+=L.qty*L.price; }
    });
    return [...m.values()];
  }
  function renderTools(){
    const hit = LINES.filter(matchQ);
    body.innerHTML = `<div class="card">
        <div class="gt">ค้นหา / กรองแถว</div>
        <input type="search" id="vc-q" placeholder="เช่น 17497 · ดำ · 105 · ชื่อร้าน" value="${esc(query)}" style="width:100%">
        <div class="muted" style="margin-top:4px">เจอ ${hit.length} จาก ${LINES.length} แถว · ติ๊กอยู่ ${hit.filter(L=>L.on).length}</div>
        <div class="row2"><button data-act="tick-hit">☑ ติ๊กที่เจอ</button><button data-act="untick-hit">☐ เอาติ๊กออกที่เจอ</button><button data-act="untick-all">ล้างติ๊กทั้งหมด</button></div>
      </div>
      <div class="card">
        <div class="gt">ตั้งจำนวนหลายแถว</div>
        <div class="row2">ตั้งเป็น <input type="number" id="vc-setq" min="1" value="10" style="width:80px"> ชิ้น ให้
          <button data-act="setq-on">แถวที่ติ๊ก</button><button data-act="setq-hit">แถวที่ค้นเจอ</button></div>
        <div class="row2">ติ๊กเฉพาะแถวที่จำนวน ≥ <input type="number" id="vc-minq" min="1" value="2" style="width:70px"> <button data-act="tick-min">ติ๊ก</button></div>
        <div class="muted">เว็บบังคับขั้นต่ำ 1 ชิ้นต่อแถว · ไม่อยากสั่งแถวไหนให้เอาติ๊กออก</div>
      </div>
      <div class="card"><div class="gt">ร้านในตะกร้า</div>
        <table><tr><th>ร้าน</th><th class="n">แถว</th><th class="n">ติ๊ก</th><th class="n">¥ ที่ติ๊ก</th></tr>
        ${shops().map((s,i)=>`<tr><td><a class="shop" data-shop="${i}">${esc(s.seller)}</a></td><td class="n">${s.n}</td><td class="n">${s.on}</td><td class="n">${s.yuan?fmt(s.yuan,2):'-'}</td></tr>`).join('')}</table></div>`;
    ft.innerHTML = `<span class="msg"></span>`;
    const q = body.querySelector('#vc-q');
    q.oninput = () => { query = q.value; applyFilter(); const p = q.selectionStart; renderTools(); const n = body.querySelector('#vc-q'); n.focus(); n.setSelectionRange(p,p); };
  }
  async function bulkQty(list, n){
    if(busy) return; busy = true; let c = 0, i = 0;
    for(const L of list){ setMsg(`กำลังตั้ง ${++i}/${list.length}…`); if(setQty(L,n)){ c++; await sleep(250); } }
    recount(); busy = false; await sleep(300); render(); setMsg(`ตั้งจำนวนแล้ว ${c} แถว`);
  }

  // ── ฿ สรุป ──
  function renderSum(){
    const on = LINES.filter(L=>L.on);
    const pcs = on.reduce((s,L)=>s+L.qty,0), yuan = on.reduce((s,L)=>s+L.qty*L.price,0);
    body.innerHTML = `<div class="card">
        <div class="row2">เรท 1 ¥ = <input type="number" id="vc-rate" step="0.01" min="0" value="${rate}" style="width:80px"> ฿ <span class="muted">(เรทจริงดูที่หน้ายืนยันสั่งซื้อ)</span></div>
        <div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:6px">
          <div><div class="muted">ติ๊กอยู่</div><b style="font-size:18px">${on.length}</b> แถว · <b>${fmt(pcs)}</b> ชิ้น</div>
          <div><div class="muted">ค่าสินค้า</div><b style="font-size:18px">¥${fmt(yuan,2)}</b></div>
          <div><div class="muted">ประมาณเป็นบาท</div><b style="font-size:20px;color:#c2410c">฿${fmt(yuan*rate)}</b></div>
        </div>
        <div class="muted" style="margin-top:4px">ยังไม่รวมค่าขนส่งจีน-ไทย/ค่าบริการ</div>
      </div>
      <div class="card"><div class="gt">แยกร้าน</div>
        <table><tr><th>ร้าน</th><th class="n">ชิ้น</th><th class="n">¥</th><th class="n">฿</th></tr>
        ${shops().filter(s=>s.on).map(s=>`<tr><td>${esc(s.seller)}</td><td class="n">${fmt(s.pcs)}</td><td class="n">${fmt(s.yuan,2)}</td><td class="n">${fmt(s.yuan*rate)}</td></tr>`).join('')||'<tr><td colspan="4" class="muted">ยังไม่ได้ติ๊ก</td></tr>'}</table></div>
      <div class="card"><div class="gt">รายแถวที่ติ๊ก</div>
        <table><tr><th>สี · ขนาด</th><th class="n">ชิ้น</th><th class="n">¥/ชิ้น</th><th class="n">฿/ชิ้น</th></tr>
        ${on.map(L=>`<tr><td>${esc(L.color)}${L.size?' · '+esc(L.size):''}<div class="muted">${esc(L.seller)}</div></td><td class="n">${fmt(L.qty)}</td><td class="n">${fmt(L.price,2)}</td><td class="n">${fmt(L.price*rate,1)}</td></tr>`).join('')}</table></div>`;
    ft.innerHTML = `<span class="msg"></span><button class="go" data-act="copy" ${on.length?'':'disabled'}>📋 คัดลอกไปวางในชีต</button>`;
    const r = body.querySelector('#vc-rate');
    r.onchange = () => { rate = parseFloat(r.value)||0; localStorage.setItem('vcbRate', String(rate)); render(); };
  }
  async function copyTsv(){
    const plan = {}; // sig → plan line
    if(PLAN) planGroups().forEach(g=>{ const id = groupProduct(g); g.lines.forEach(pl=>{ const r = resolve(pl,id); if(r.L) plan[r.L.sig] = pl; }); });
    const head = ['ร้าน','สินค้า','สี','ขนาด','จำนวน','¥/ชิ้น','¥ รวม','฿/ชิ้น','฿ รวม','สินค้าในแอป','ทุนในแอป ฿/ชิ้น','รหัส 1688'];
    const rows = LINES.filter(L=>L.on).map(L=>{
      const pl = plan[L.sig];
      return [L.seller, L.title, L.color, L.size, L.qty, L.price, +(L.qty*L.price).toFixed(2), +(L.price*rate).toFixed(2), +(L.qty*L.price*rate).toFixed(2),
        pl?`${pl.t} · ${pl.c}${pl.s?' '+pl.s:''}`:'', pl&&pl.b||'', L.itemId];
    });
    const tsv = [head,...rows].map(r=>r.map(v=>String(v).replace(/[\t\n]/g,' ')).join('\t')).join('\n');
    try{ await navigator.clipboard.writeText(tsv); setMsg(`คัดลอก ${rows.length} แถวแล้ว — ไปวางในชีตได้เลย`); }
    catch(e){ const t = document.createElement('textarea'); t.value = tsv; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); setMsg(`คัดลอก ${rows.length} แถวแล้ว`); }
  }

  // ── events ──
  box.addEventListener('click', async e=>{
    if(box.classList.contains('min')){ box.classList.remove('min'); document.documentElement.classList.add('vcb-open'); return; }
    const pk = e.target.closest('[data-open-pp],[data-pick-prod],[data-pick-line]');
    if(pk){
      if(pk.dataset.openPp!==undefined){ openPP = openPP===pk.dataset.openPp ? null : pk.dataset.openPp; ppFilter=''; render(); }
      else if(pk.dataset.pickProd!==undefined){
        const pp = pk.dataset.pp; prodPick[pp] = pk.dataset.pickProd; openPP = null;
        planGroups().find(g=>g.p===pp)?.lines.forEach(pl=>{ delete pick[pl.k]; });
        render();
      } else { pick[pk.dataset.pk] = pk.dataset.pickLine; render(); }
      return;
    }
    const t = e.target.closest('[data-tab],[data-act],[data-shop]'); if(!t) return;
    if(t.dataset.tab){ tab = t.dataset.tab; render(); return; }
    if(t.dataset.shop!==undefined){
      const s = shops()[+t.dataset.shop]; if(!s) return;
      const el = s.first.prow || s.first.row; el.scrollIntoView({behavior:'smooth',block:'center'});
      el.classList.add('vcb-flash'); setTimeout(()=>el.classList.remove('vcb-flash'),1500); return;
    }
    const a = t.dataset.act;
    if(a==='close'){ api.close(); return; }
    if(a==='min'){ box.classList.add('min'); document.documentElement.classList.remove('vcb-open'); return; }
    if(busy) return;
    const hit = () => LINES.filter(matchQ);
    if(a==='reload'){ await loadPlan(); render(); }
    else if(a==='apply') await applyPlan();
    else if(a==='untick-extra'){
      const used = new Set(); planGroups().forEach(g=>{ const id = groupProduct(g); g.lines.forEach(pl=>{ const r = resolve(pl,id); if(r.L) used.add(r.L.bid); }); });
      LINES.forEach(L=>{ if(!used.has(L.bid)) setOn(L,false); }); recount(); render();
    }
    else if(a==='tick-hit'){ hit().forEach(L=>setOn(L,true)); recount(); render(); }
    else if(a==='untick-hit'){ hit().forEach(L=>setOn(L,false)); recount(); render(); }
    else if(a==='untick-all'){ LINES.forEach(L=>setOn(L,false)); recount(); render(); }
    else if(a==='tick-min'){ const m = +(body.querySelector('#vc-minq')||{}).value||1; LINES.forEach(L=>setOn(L, L.qty>=m)); recount(); render(); }
    else if(a==='setq-on' || a==='setq-hit'){
      const n = +(body.querySelector('#vc-setq')||{}).value; if(!(n>=1)) return alert('ใส่จำนวนตั้งแต่ 1 ขึ้นไป');
      const list = a==='setq-on' ? LINES.filter(L=>L.on) : hit();
      if(!list.length) return alert('ไม่มีแถวให้ตั้ง');
      if(confirm(`ตั้งจำนวนเป็น ${n} ชิ้น ให้ ${list.length} แถว?`)) await bulkQty(list, n);
    }
    else if(a==='copy') await copyTsv();
  });
  box.addEventListener('input', e=>{
    if(e.target.dataset.ppf===undefined) return;
    ppFilter = e.target.value; const pos = e.target.selectionStart; render();
    const n = body.querySelector('[data-ppf]'); if(n){ n.focus(); n.setSelectionRange(pos,pos); }
  });
  box.addEventListener('change', e=>{
    const t = e.target;
    if(t.dataset.pp!==undefined){
      prodPick[t.dataset.pp] = t.value;
      planGroups().find(g=>g.p===t.dataset.pp)?.lines.forEach(pl=>{ delete pick[pl.k]; });
      render();
    } else if(t.dataset.pk!==undefined){
      pick[t.dataset.pk] = t.value; render();
    }
  });
  // ผู้ใช้กด −/+/ติ๊กบนหน้าเว็บเอง → อัปเดตแผง
  let deb = 0;
  const onPage = e => { if(busy || box.contains(e.target)) return; clearTimeout(deb); deb = setTimeout(()=>{ if(tab!=='tools' || !body.contains(document.activeElement)) render(); }, 400); };
  document.addEventListener('change', onPage, true);
  document.addEventListener('click', onPage, true);

  async function loadPlan(){
    setMsg('กำลังโหลดแผน…');
    try{
      const [plan, map, links] = await Promise.all([fbGet('vcbPlan'), fbGet('vcbMap'), fbGet('vcbLinks').catch(()=>null)]);
      PLAN = plan && Array.isArray(plan.lines) && plan.lines.length ? plan : null;
      MAP = map || {};
      LINKS = (links && links.links) || {};
    }catch(e){ PLAN = null; alert('โหลดแผนจากแอปไม่สำเร็จ: '+e.message); }
    LINES = readLines(); applyLinks(); autoProd = {};
  }

  const api = window.__vcbCart = {
    show(){ box.style.display=''; box.classList.remove('min'); document.documentElement.classList.add('vcb-open'); LINES = readLines(); applyLinks(); autoProd = {}; render(); },
    close(){
      document.removeEventListener('change', onPage, true);
      document.removeEventListener('click', onPage, true);
      LINES.forEach(L=>{ L.row.classList.remove('vcb-hide'); L.prow && L.prow.classList.remove('vcb-hide'); });
      box.remove(); pad.remove(); document.documentElement.classList.remove('vcb-open'); delete window.__vcbCart;
    },
  };

  if(!LINES.length){ body.innerHTML = '<div class="card">ไม่พบรายการในตะกร้า (หน้าเว็บอาจเปลี่ยนรูปแบบ)</div>'; renderTabs(); return; }
  loadPlan().then(()=>{ tab = PLAN ? 'plan' : 'tools'; render(); });
})();
