// Admin App — Investment System
// অ্যাডমিন যাচাই: admins/{uid} ডকুমেন্ট থাকলেই অ্যাডমিন (UID-based)।
"use strict";
const $ = id => document.getElementById(id);
const REFERRAL_BONUS_PERCENT = 5; // রেফার করা ইউজারের অনুমোদিত ডিপোজিটের ৫%
let unsubs = [], allUsers = [], allDeposits = [], allWithdrawals = [], allPlans = [], allClaimRequests = [], allInvestments = [];
let welcomeSettings = null, allWelcomeRequests = [], allRedeemRequests = [], allMessages = [], allCheckins = [], planSeats = {};
let paymentSettings = null;
const DEFAULT_BKASH_NUMBER = "01641568707"; // settings/payment সেট না থাকলে এই নম্বর
let openThreadUid = null;

function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 3400); }
function taka(n) { return "৳" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 }); }
function normalizePhone(phone) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("880")) d = "0" + d.slice(3);
  return d;
}
function phoneToEmail(phone) { return normalizePhone(phone) + "@investment.local"; }
function fmtDate(ts) { return ts && ts.toDate ? ts.toDate().toLocaleString("bn-BD") : "—"; }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

$("themeBtn").onclick = () => {
  const dark = document.body.classList.toggle("dark");
  localStorage.setItem("theme", dark ? "dark" : "light");
  $("themeBtn").textContent = dark ? "☀️ লাইট" : "🌙 ডার্ক";
};
if (localStorage.getItem("theme") === "dark") $("themeBtn").click();

document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => {
  document.querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("active", x === b));
  ["dashboard","users","deposits","withdrawals","claims","bonus","support","plans","notify","alerts"]
    .forEach(t => $("tab-" + t).classList.toggle("hidden", t !== b.dataset.tab));
});

// ---------- Auth (admin only) ----------
$("authBtn").onclick = async () => {
  $("authError").textContent = "";
  if (!/^01\d{9}$/.test(normalizePhone($("phoneInput").value)))
    { $("authError").textContent = "সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (01 দিয়ে শুরু)।"; return; }
  $("authBtn").disabled = true;
  try { await auth.signInWithEmailAndPassword(phoneToEmail($("phoneInput").value), $("passwordInput").value); }
  catch (e) { $("authError").textContent = "লগইন ব্যর্থ: নম্বর বা পাসওয়ার্ড ভুল।"; }
  finally { $("authBtn").disabled = false; }
};
$("logoutBtn").onclick = () => auth.signOut();

auth.onAuthStateChanged(async user => {
  unsubs.forEach(u => u()); unsubs = [];
  if (!user) { showApp(false); return; }
  let adminDoc;
  try { adminDoc = await db.collection("admins").doc(user.uid).get(); }
  catch (e) {
    $("authError").textContent = "অ্যাডমিন যাচাই করা যায়নি (নেটওয়ার্ক সমস্যা হতে পারে): " + e.message;
    await auth.signOut(); return;
  }
  if (!adminDoc.exists) {
    $("authError").textContent = "⛔ এই অ্যাকাউন্ট অ্যাডমিন নয়। admins collection-এ আপনার UID যোগ করুন।";
    await auth.signOut(); return;
  }
  showApp(true); startListeners();
});
function showApp(on) {
  $("authView").classList.toggle("hidden", on);
  $("appView").classList.toggle("hidden", !on);
  $("logoutBtn").classList.toggle("hidden", !on);
}

function startListeners() {
  unsubs.push(db.collection("users").orderBy("createdAt", "desc").onSnapshot(s => {
    allUsers = s.docs.map(d => ({ id: d.id, ...d.data() })); renderUsers(); renderStats(); renderNoticeTargets(); renderAlerts();
  }, err => { console.warn("users", err.message); toast("ইউজার তালিকা লোড হয়নি: " + err.message); }));
  unsubs.push(db.collection("deposits").orderBy("createdAt", "desc").onSnapshot(s => {
    allDeposits = s.docs.map(d => ({ id: d.id, ...d.data() })); renderDeposits(); renderStats(); renderAlerts();
  }, err => { console.warn("deposits", err.message); toast("তালিকা লোড হয়নি: " + err.message); }));
  unsubs.push(db.collection("withdrawals").orderBy("createdAt", "desc").onSnapshot(s => {
    allWithdrawals = s.docs.map(d => ({ id: d.id, ...d.data() })); renderWithdrawals(); renderStats(); renderAlerts();
  }, err => { console.warn("withdrawals", err.message); toast("তালিকা লোড হয়নি: " + err.message); }));
  unsubs.push(db.collection("claimRequests").orderBy("createdAt", "desc").onSnapshot(s => {
    allClaimRequests = s.docs.map(d => ({ id: d.id, ...d.data() })); renderClaims(); renderStats(); renderAlerts();
  }, err => { console.warn("claimRequests", err.message); toast("তালিকা লোড হয়নি: " + err.message); }));
  unsubs.push(db.collection("plans").orderBy("createdAt", "desc").onSnapshot(s => {
    allPlans = s.docs.map(d => ({ id: d.id, ...d.data() })); renderPlans();
  }, err => { console.warn("plans", err.message); toast("প্ল্যান লোড হয়নি: " + err.message); }));
  unsubs.push(db.collection("investments").orderBy("createdAt", "desc").onSnapshot(s => {
    allInvestments = s.docs.map(d => ({ id: d.id, ...d.data() }));
    $("sActiveInv").textContent = allInvestments.filter(i => i.status === "active").length;
    renderAlerts();
  }));
  unsubs.push(db.collection("planSeats").onSnapshot(s => {
    planSeats = {}; s.docs.forEach(d => planSeats[d.id] = d.data().count || 0);
    renderPlans();
  }, err => console.warn("planSeats", err.message)));
  unsubs.push(db.collection("settings").doc("welcomeBonus").onSnapshot(doc => {
    welcomeSettings = doc.exists ? doc.data() : null; renderWelcomeSettings();
  }, err => console.warn("settings", err.message)));
  unsubs.push(db.collection("settings").doc("payment").onSnapshot(doc => {
    paymentSettings = doc.exists ? doc.data() : null; renderPaymentSettings();
  }, err => console.warn("settings/payment", err.message)));
  unsubs.push(db.collection("welcomeBonusRequests").orderBy("createdAt", "desc").onSnapshot(s => {
    allWelcomeRequests = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderWelcomeRequests(); renderBonusCount();
  }, err => console.warn("welcomeBonusRequests", err.message)));
  unsubs.push(db.collection("pointsRedeemRequests").orderBy("createdAt", "desc").onSnapshot(s => {
    allRedeemRequests = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderRedeemRequests(); renderBonusCount();
  }, err => console.warn("pointsRedeemRequests", err.message)));
  unsubs.push(db.collection("checkins").onSnapshot(s => {
    allCheckins = s.docs.map(d => d.data()); renderRedeemRequests();
  }, err => console.warn("checkins", err.message)));
  unsubs.push(db.collection("messages").orderBy("createdAt", "desc").onSnapshot(s => {
    allMessages = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderThreads();
  }, err => console.warn("messages", err.message)));
}

function renderStats() {
  $("sUsers").textContent = allUsers.length;
  $("sDeposits").textContent = taka(allDeposits.filter(d => d.status === "approved").reduce((s, d) => s + d.amount, 0));
  $("sWithdrawals").textContent = taka(allWithdrawals.filter(w => w.status === "approved").reduce((s, w) => s + w.amount, 0));
  const pd = allDeposits.filter(d => d.status === "pending").length;
  const pw = allWithdrawals.filter(w => w.status === "pending").length;
  $("sPendDep").textContent = pd; $("sPendWd").textContent = pw;
  $("depCount").textContent = pd ? `(${pd})` : ""; $("wdCount").textContent = pw ? `(${pw})` : "";
  const pc = allClaimRequests.filter(c => c.status === "pending").length;
  $("sPendClaim").textContent = pc; $("claimCount").textContent = pc ? `(${pc})` : "";
}

// ---------- Users ----------
$("userSearch").oninput = renderUsers;
function renderUsers() {
  const q = ($("userSearch").value || "").toLowerCase();
  const list = allUsers.filter(u => !q || (u.name || "").toLowerCase().includes(q) || (u.phone || "").includes(q));
  $("userList").innerHTML = list.length ? list.map(u => `
    <div class="row"><span><b>${esc(u.name)}</b> · ${esc(u.phone)}<br>
      <span class="muted">ব্যালেন্স ${taka(u.balance)} · বিনিয়োগ ${taka(u.totalInvested)} · লাভ ${taka(u.totalProfit)} · কোড ${esc(u.referralCode || "—")}</span></span>
      <span>
        <span class="badge ${u.status === "blocked" ? "blocked" : "active"}">${u.status === "blocked" ? "ব্লক" : "সক্রিয়"}</span><br>
        <button class="small outline" onclick="adjustBalance('${u.id}')">ব্যালেন্স ±</button>
        <button class="small ${u.status === "blocked" ? "" : "danger"}" onclick="toggleBlock('${u.id}','${u.status}')">${u.status === "blocked" ? "আনব্লক" : "ব্লক"}</button>
      </span></div>`).join("") : `<p class="muted">কোনো ইউজার নেই।</p>`;
}

window.toggleBlock = async (uid, status) => {
  try {
    await db.collection("users").doc(uid).update({ status: status === "blocked" ? "active" : "blocked" });
    toast(status === "blocked" ? "ইউজার আনব্লক হয়েছে।" : "ইউজার ব্লক হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

window.adjustBalance = async uid => {
  const input = prompt("কত টাকা যোগ (+) বা বিয়োগ (-) করবেন? যেমন: 500 বা -200");
  if (input === null) return;
  const delta = Number(input);
  if (!delta) return toast("সঠিক সংখ্যা দিন।");
  try {
    await db.runTransaction(async tx => {
      const ref = db.collection("users").doc(uid);
      const doc = await tx.get(ref);
      const newBal = (doc.data().balance || 0) + delta;
      if (newBal < 0) throw new Error("ব্যালেন্স ঋণাত্মক হতে পারে না।");
      tx.update(ref, { balance: newBal });
      tx.set(db.collection("profits").doc(), {
        userId: uid, planName: "Admin adjustment", amount: delta,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      tx.set(db.collection("notifications").doc(), {
        userId: uid, title: "ব্যালেন্স আপডেট",
        message: `অ্যাডমিন আপনার ব্যালেন্সে ${delta > 0 ? "+" : ""}${taka(delta)} সমন্বয় করেছেন।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("✅ ব্যালেন্স আপডেট হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

// ---------- Deposits ----------
function statusBadge(s) {
  return `<span class="badge ${esc(s)}">${{ pending: "পেন্ডিং", approved: "অনুমোদিত", rejected: "প্রত্যাখ্যাত" }[s] || s}</span>`;
}
function renderDeposits() {
  $("depositList").innerHTML = allDeposits.length ? allDeposits.map(d => `
    <div class="row"><span><b>${taka(d.amount)}</b> · ${esc(d.method)}<br>
      <span class="muted">${esc(d.userPhone || d.userId)} · TrxID: ${esc(d.trxId)} · ${fmtDate(d.createdAt)}</span></span>
      <span>${statusBadge(d.status)}
      ${d.status === "pending" ? `<br><button class="small" onclick="approveDeposit('${d.id}')">Approve</button>
      <button class="small danger" onclick="rejectDeposit('${d.id}')">Reject</button>` : ""}</span></div>`).join("")
    : `<p class="muted">কোনো ডিপোজিট অনুরোধ নেই।</p>`;
}

window.approveDeposit = async depId => {
  const dep0 = allDeposits.find(d => d.id === depId);
  if (!confirm(`TrxID, পরিমাণ, প্রাপক নম্বর এবং প্রেরকের নম্বর (${dep0 ? (dep0.userPhone || "অজানা") : "অজানা"}) যাচাই করেছেন তো? প্রেরকের নম্বর এই ইউজারের নম্বরের সঙ্গে না মিললে Approve করবেন না, অন্যের পেমেন্টের TrxID হতে পারে। অনুমোদন দিলে ব্যালেন্স যোগ হবে।`)) return;
  try {
    await db.runTransaction(async tx => {
      const depRef = db.collection("deposits").doc(depId);
      const depDoc = await tx.get(depRef);
      const dep = depDoc.data();
      if (!dep || dep.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      const userRef = db.collection("users").doc(dep.userId);
      const userDoc = await tx.get(userRef);
      const user = userDoc.data();
      tx.update(depRef, { status: "approved", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      tx.update(userRef, { balance: (user.balance || 0) + dep.amount });
      tx.set(db.collection("notifications").doc(), {
        userId: dep.userId, title: "ডিপোজিট অনুমোদিত ✅",
        message: `${taka(dep.amount)} আপনার ব্যালেন্সে যোগ হয়েছে।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      // রেফারেল বোনাস: শুধু অনুমোদিত ডিপোজিটে, প্রতি ডিপোজিটে একবার
      if (user.referredBy && user.referredBy !== dep.userId) {
        const refRef = db.collection("users").doc(user.referredBy);
        const refDoc = await tx.get(refRef);
        if (refDoc.exists) {
          const bonus = Math.floor(dep.amount * REFERRAL_BONUS_PERCENT) / 100;
          tx.update(refRef, { balance: (refDoc.data().balance || 0) + bonus });
          tx.set(db.collection("referrals").doc(), {
            referrerId: user.referredBy, referredUserId: dep.userId, referredPhone: user.phone || "", depositId: depId,
            depositAmount: dep.amount, percent: REFERRAL_BONUS_PERCENT, bonus,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          });
          tx.set(db.collection("notifications").doc(), {
            userId: user.referredBy, title: "রেফারেল বোনাস 🎉",
            message: `আপনার রেফার করা ইউজারের ডিপোজিটে ${taka(bonus)} বোনাস পেয়েছেন।`,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          });
        }
      }
    });
    toast("✅ ডিপোজিট অনুমোদিত, ব্যালেন্স যোগ হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

window.rejectDeposit = async depId => {
  if (!confirm("এই ডিপোজিট প্রত্যাখ্যান করবেন?")) return;
  try {
    // transaction-এ pending যাচাই: approve হয়ে যাওয়া ডিপোজিট পরে
    // reject করে রেকর্ড উল্টে দেওয়া যাবে না।
    await db.runTransaction(async tx => {
      const depRef = db.collection("deposits").doc(depId);
      const depDoc = await tx.get(depRef);
      const dep = depDoc.data();
      if (!dep || dep.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      tx.update(depRef, { status: "rejected", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      // TrxID মুক্ত করা হয়, যাতে ভুলবশত প্রত্যাখ্যান হলে বা অন্যের
      // TrxID দিয়ে কেউ আটকে দিলে সঠিক ইউজার আবার সাবমিট করতে পারে।
      // Approve হওয়া ডিপোজিটের TrxID কখনো মুক্ত হয় না।
      tx.delete(db.collection("trxIds").doc(dep.trxId));
      tx.set(db.collection("notifications").doc(), {
        userId: dep.userId, title: "ডিপোজিট প্রত্যাখ্যাত",
        message: `${taka(dep.amount)} ডিপোজিট অনুরোধ (TrxID: ${dep.trxId}) প্রত্যাখ্যান করা হয়েছে। সঠিক তথ্য দিয়ে আবার চেষ্টা করুন।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("ডিপোজিট প্রত্যাখ্যান করা হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

// ---------- Withdrawals (hold-on-request) ----------
function renderWithdrawals() {
  $("withdrawList").innerHTML = allWithdrawals.length ? allWithdrawals.map(w => `
    <div class="row"><span><b>${taka(w.amount)}</b> · ${esc(w.method)} → ${esc(w.accountNumber)}<br>
      <span class="muted">${esc(w.userPhone || w.userId)} · ${fmtDate(w.createdAt)}</span></span>
      <span>${statusBadge(w.status)}
      ${w.status === "pending" ? `<br><button class="small" onclick="approveWithdraw('${w.id}')">Approve</button>
      <button class="small danger" onclick="rejectWithdraw('${w.id}')">Reject</button>` : ""}</span></div>`).join("")
    : `<p class="muted">কোনো উইথড্র অনুরোধ নেই।</p>`;
}

window.approveWithdraw = async wdId => {
  if (!confirm("ইউজারকে টাকা পাঠিয়েছেন তো? Approve করলে hold করা টাকাই চূড়ান্তভাবে কাটা হবে (আবার কাটা হবে না)।")) return;
  try {
    await db.runTransaction(async tx => {
      const ref = db.collection("withdrawals").doc(wdId);
      const doc = await tx.get(ref);
      const w = doc.data();
      if (!w || w.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      // টাকা অনুরোধের সময়ই hold/কাটা হয়েছে, তাই এখানে ব্যালেন্স আবার কাটা হয় না।
      tx.update(ref, { status: "approved", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      tx.set(db.collection("notifications").doc(), {
        userId: w.userId, title: "উইথড্র অনুমোদিত ✅",
        message: `${taka(w.amount)} আপনার ${w.method} নম্বরে পাঠানো হয়েছে।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("✅ উইথড্র অনুমোদিত।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

window.rejectWithdraw = async wdId => {
  if (!confirm("প্রত্যাখ্যান করলে hold করা টাকা ইউজারের ব্যালেন্সে ফেরত যাবে। নিশ্চিত?")) return;
  try {
    await db.runTransaction(async tx => {
      const ref = db.collection("withdrawals").doc(wdId);
      const doc = await tx.get(ref);
      const w = doc.data();
      if (!w || w.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      const userRef = db.collection("users").doc(w.userId);
      const userDoc = await tx.get(userRef);
      tx.update(ref, { status: "rejected", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      tx.update(userRef, { balance: (userDoc.data().balance || 0) + w.amount });
      tx.set(db.collection("notifications").doc(), {
        userId: w.userId, title: "উইথড্র প্রত্যাখ্যাত",
        message: `${taka(w.amount)} আপনার ব্যালেন্সে ফেরত দেওয়া হয়েছে।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("উইথড্র প্রত্যাখ্যান, টাকা ফেরত গেছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

// ---------- Claim requests (পথ A: লাভের অনুরোধ) ----------
// User App-এর accruedProfit-এর একই সূত্র: profitPercent প্রতি profitPeriod-এ
// (daily=1 দিন, weekly=7, monthly=30), মেয়াদ শেষ হলে আর লাভ জমে না।
function periodDays(p) { return p === "weekly" ? 7 : p === "monthly" ? 30 : 1; }
function accruedProfit(inv, now = Date.now()) {
  if (!inv.startDate) return 0;
  const start = inv.startDate.toMillis ? inv.startDate.toMillis() : inv.startDate;
  const elapsedDays = Math.min((now - start) / 86400000, inv.durationDays);
  if (elapsedDays <= 0) return 0;
  const periods = Math.floor(elapsedDays / periodDays(inv.profitPeriod));
  const total = inv.amount * (inv.profitPercent / 100) * periods;
  return Math.max(0, total - (inv.claimedAmount || 0));
}

function renderClaims() {
  $("claimList").innerHTML = allClaimRequests.length ? allClaimRequests.map(c => {
    const u = allUsers.find(x => x.id === c.userId);
    const who = u ? `${esc(u.name || "")} · ${esc(u.phone || "")}` : esc(c.userId);
    return `<div class="row"><span><b>${taka(c.amount)}</b> · ${esc(c.planName || "")}<br>
      <span class="muted">${who} · ${fmtDate(c.createdAt)}</span></span>
      <span>${statusBadge(c.status)}
      ${c.status === "pending" ? `<br><button class="small" onclick="approveClaim('${c.id}')">Approve</button>
      <button class="small danger" onclick="rejectClaim('${c.id}')">Reject</button>` : ""}</span></div>`;
  }).join("") : `<p class="muted">কোনো লাভের অনুরোধ নেই।</p>`;
}

window.approveClaim = async claimId => {
  if (!confirm("লাভের হিসাব যাচাই করে অনুমোদন দেবেন? অনুমোদন দিলে পরিমাণটা ইউজারের ব্যালেন্সে যোগ হবে।")) return;
  try {
    await db.runTransaction(async tx => {
      const claimRef = db.collection("claimRequests").doc(claimId);
      const claimDoc = await tx.get(claimRef);
      const claim = claimDoc.data();
      if (!claim || claim.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      const invRef = db.collection("investments").doc(claim.investmentId);
      const userRef = db.collection("users").doc(claim.userId);
      const [invDoc, userDoc] = await Promise.all([tx.get(invRef), tx.get(userRef)]);
      if (!invDoc.exists) throw new Error("বিনিয়োগটি পাওয়া যায়নি।");
      if (!userDoc.exists) throw new Error("ইউজার পাওয়া যায়নি।");
      const inv = invDoc.data(), user = userDoc.data();
      if (inv.userId !== claim.userId) throw new Error("বিনিয়োগটি এই ইউজারের নয়।");
      // জমা লাভ আবার হিসাব করে মেলানো: অনুরোধের পরিমাণ তার বেশি হলে থামা
      const due = Math.floor(accruedProfit(inv) * 100) / 100;
      if (!(claim.amount > 0) || claim.amount > due + 0.001)
        throw new Error(`অনুরোধের পরিমাণ ${taka(claim.amount)} জমা লাভ ${taka(due)}-এর বেশি। অনুমোদন দেওয়া যাবে না।`);
      const matured = inv.startDate && (Date.now() - inv.startDate.toMillis()) / 86400000 >= inv.durationDays;
      tx.update(claimRef, { status: "approved", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      tx.update(invRef, {
        claimedAmount: (inv.claimedAmount || 0) + claim.amount,
        lastClaimedAt: firebase.firestore.FieldValue.serverTimestamp(),
        status: (matured || inv.status === "completed") ? "completed" : "active"
      });
      tx.update(userRef, {
        balance: (user.balance || 0) + claim.amount,
        totalProfit: (user.totalProfit || 0) + claim.amount
      });
      tx.set(db.collection("profits").doc(), {
        userId: claim.userId, investmentId: claim.investmentId,
        planName: claim.planName || inv.planName, amount: claim.amount,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      tx.set(db.collection("notifications").doc(), {
        userId: claim.userId, title: "লাভ অনুমোদিত ✅",
        message: `${taka(claim.amount)} লাভ আপনার ব্যালেন্সে যোগ হয়েছে।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("✅ লাভ অনুমোদিত, ব্যালেন্সে যোগ হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

window.rejectClaim = async claimId => {
  if (!confirm("এই লাভের অনুরোধ প্রত্যাখ্যান করবেন? ব্যালেন্সে কোনো বদল হবে না।")) return;
  try {
    await db.runTransaction(async tx => {
      const claimRef = db.collection("claimRequests").doc(claimId);
      const claimDoc = await tx.get(claimRef);
      const claim = claimDoc.data();
      if (!claim || claim.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      tx.update(claimRef, { status: "rejected", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      tx.set(db.collection("notifications").doc(), {
        userId: claim.userId, title: "লাভের অনুরোধ প্রত্যাখ্যাত",
        message: `${taka(claim.amount)} লাভের অনুরোধ প্রত্যাখ্যান করা হয়েছে। সমস্যা মনে হলে অ্যাডমিনের সঙ্গে যোগাযোগ করুন।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("লাভের অনুরোধ প্রত্যাখ্যান করা হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

// ---------- Plans ----------
$("planSaveBtn").onclick = async () => {
  const data = {
    name: $("planName").value.trim(),
    profitPercent: Number($("planPercent").value),
    profitPeriod: $("planPeriod").value,
    minAmount: Number($("planMin").value),
    maxAmount: Number($("planMax").value),
    durationDays: Number($("planDuration").value),
    seatLimit: Math.max(0, Math.floor(Number($("planSeatLimit").value) || 0))
  };
  if (!data.name || data.name.length > 100 || !(data.profitPercent >= 0) || data.profitPercent > 1000
      || !(data.minAmount > 0) || !(data.maxAmount > 0) || !(data.durationDays >= 1) || data.durationDays > 3650
      || data.seatLimit > 1000000)
    return toast("সব ঘর সঠিকভাবে পূরণ করুন (লাভ সর্বোচ্চ ১০০০%, মেয়াদ সর্বোচ্চ ৩৬৫০ দিন)।");
  if (data.minAmount > data.maxAmount) return toast("সর্বনিম্ন পরিমাণ সর্বোচ্চের বেশি হতে পারে না।");
  const id = $("planId").value;
  $("planSaveBtn").disabled = true; // ডাবল-ক্লিকে দুটি প্ল্যান রোধ
  try {
    if (id) {
      await db.collection("plans").doc(id).update(data);
      toast("✅ প্ল্যান আপডেট হয়েছে।");
    } else {
      await db.collection("plans").add({
        ...data, status: "active",
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      toast("✅ নতুন প্ল্যান তৈরি হয়েছে।");
    }
    resetPlanForm();
  } catch (e) { toast("সমস্যা: " + e.message); }
  finally { $("planSaveBtn").disabled = false; }
};
$("planCancelBtn").onclick = resetPlanForm;
function resetPlanForm() {
  $("planId").value = ""; $("planFormTitle").textContent = "নতুন প্ল্যান";
  ["planName","planPercent","planMin","planMax","planDuration","planSeatLimit"].forEach(i => $(i).value = "");
  $("planCancelBtn").classList.add("hidden");
}
window.editPlan = id => {
  const p = allPlans.find(x => x.id === id); if (!p) return;
  $("planId").value = id; $("planFormTitle").textContent = "প্ল্যান এডিট: " + p.name;
  $("planName").value = p.name; $("planPercent").value = p.profitPercent;
  $("planPeriod").value = p.profitPeriod; $("planMin").value = p.minAmount;
  $("planMax").value = p.maxAmount; $("planDuration").value = p.durationDays;
  $("planSeatLimit").value = p.seatLimit || "";
  $("planCancelBtn").classList.remove("hidden");
  document.querySelector('[data-tab="plans"]').click();
};
window.togglePlan = async (id, status) => {
  try {
    await db.collection("plans").doc(id).update({ status: status === "active" ? "off" : "active" });
    toast(status === "active" ? "প্ল্যান বন্ধ করা হয়েছে।" : "প্ল্যান চালু করা হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};
function renderPlans() {
  const periodBn = { daily: "প্রতিদিন", weekly: "প্রতি সপ্তাহে", monthly: "প্রতি মাসে" };
  $("planList").innerHTML = allPlans.length ? allPlans.map(p => `
    <div class="row"><span><b>${esc(p.name)}</b><br>
      <span class="muted">${esc(p.profitPercent)}% (${esc(periodBn[p.profitPeriod] || p.profitPeriod)}) · ${taka(p.minAmount)}–${taka(p.maxAmount)} · ${esc(p.durationDays)} দিন<br>
      সিট: ${planSeats[p.id] || 0}${Number(p.seatLimit || 0) > 0 ? "/" + p.seatLimit : " (সীমাহীন)"} ভর্তি</span></span>
      <span><span class="badge ${p.status === "active" ? "active" : "off"}">${p.status === "active" ? "চালু" : "বন্ধ"}</span><br>
      <button class="small outline" onclick="editPlan('${p.id}')">এডিট</button>
      <button class="small outline" onclick="fixSeats('${p.id}')">সিট সংখ্যা ঠিক করুন</button>
      <button class="small ${p.status === "active" ? "danger" : ""}" onclick="togglePlan('${p.id}','${p.status}')">${p.status === "active" ? "বন্ধ করুন" : "চালু করুন"}</button></span></div>`).join("")
    : `<p class="muted">কোনো প্ল্যান নেই। উপরে নতুন প্ল্যান তৈরি করুন।</p>`;
}

// ---------- Notifications ----------
function renderNoticeTargets() {
  const sel = $("noticeTarget"), cur = sel.value;
  sel.innerHTML = `<option value="all">সব ইউজার</option>` +
    allUsers.map(u => `<option value="${u.id}">${esc(u.name)} (${esc(u.phone)})</option>`).join("");
  sel.value = cur || "all";
}
$("noticeBtn").onclick = async () => {
  const title = $("noticeTitle").value.trim(), message = $("noticeMsg").value.trim();
  if (!title || !message) return toast("শিরোনাম ও বার্তা দিন।");
  if (title.length > 200 || message.length > 2000) return toast("শিরোনাম সর্বোচ্চ ২০০ ও বার্তা সর্বোচ্চ ২০০০ অক্ষর।");
  $("noticeBtn").disabled = true;
  try {
    await db.collection("notifications").add({
      userId: $("noticeTarget").value, title, message,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    $("noticeTitle").value = ""; $("noticeMsg").value = "";
    toast("✅ নোটিফিকেশন পাঠানো হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
  finally { $("noticeBtn").disabled = false; }
};

// ---------- Suspicious alerts (শুধু যাচাইয়ের ইঙ্গিত, অটো-ব্লক নয়) ----------
function renderAlerts() {
  const el = $("alertList"); if (!el) return;
  const now = Date.now(), DAY = 86400000;
  const ts = v => v && v.toMillis ? v.toMillis() : 0;
  const phoneOf = uid => { const u = allUsers.find(x => x.id === uid); return u ? (u.phone || uid) : uid; };
  const alerts = [];
  const add = (reason, phone, amount, createdAt) => alerts.push({ reason, phone, amount, createdAt });

  // ২৪ ঘণ্টার বেশি পেন্ডিং অনুরোধ
  allDeposits.filter(d => d.status === "pending" && now - ts(d.createdAt) > DAY)
    .forEach(d => add("ডিপোজিট ২৪ ঘণ্টার বেশি পেন্ডিং", d.userPhone || phoneOf(d.userId), d.amount, d.createdAt));
  allWithdrawals.filter(w => w.status === "pending" && now - ts(w.createdAt) > DAY)
    .forEach(w => add("উইথড্র ২৪ ঘণ্টার বেশি পেন্ডিং", w.userPhone || phoneOf(w.userId), w.amount, w.createdAt));
  allClaimRequests.filter(c => c.status === "pending" && now - ts(c.createdAt) > DAY)
    .forEach(c => add("লাভের অনুরোধ ২৪ ঘণ্টার বেশি পেন্ডিং", phoneOf(c.userId), c.amount, c.createdAt));

  // বড় উইথড্র: hold-সহ মোট ব্যালেন্সের ৮০%-এর বেশি
  allWithdrawals.filter(w => w.status === "pending").forEach(w => {
    const u = allUsers.find(x => x.id === w.userId);
    if (u && w.amount > 0.8 * ((u.balance || 0) + w.amount))
      add("বড় উইথড্র (ব্যালেন্সের ৮০%-এর বেশি), যাচাই করুন", w.userPhone || phoneOf(w.userId), w.amount, w.createdAt);
  });

  // ব্যালেন্স আছে কিন্তু অনুমোদিত ডিপোজিট নেই (লাভ/বোনাস/সমন্বয় হতে পারে)
  allUsers.filter(u => (u.balance || 0) > 0 &&
      !allDeposits.some(d => d.userId === u.id && d.status === "approved"))
    .forEach(u => add("ব্যালেন্স আছে কিন্তু অনুমোদিত ডিপোজিট নেই, যাচাই করুন (লাভ/বোনাস/সমন্বয় হতে পারে)", u.phone || u.id, u.balance, u.createdAt));

  // ব্লক করা ইউজারের পেন্ডিং অনুরোধ
  const blockedIds = new Set(allUsers.filter(u => u.status === "blocked").map(u => u.id));
  allDeposits.filter(d => d.status === "pending" && blockedIds.has(d.userId))
    .forEach(d => add("ব্লক করা ইউজারের পেন্ডিং ডিপোজিট", d.userPhone || phoneOf(d.userId), d.amount, d.createdAt));
  allWithdrawals.filter(w => w.status === "pending" && blockedIds.has(w.userId))
    .forEach(w => add("ব্লক করা ইউজারের পেন্ডিং উইথড্র", w.userPhone || phoneOf(w.userId), w.amount, w.createdAt));
  allClaimRequests.filter(c => c.status === "pending" && blockedIds.has(c.userId))
    .forEach(c => add("ব্লক করা ইউজারের পেন্ডিং লাভের অনুরোধ", phoneOf(c.userId), c.amount, c.createdAt));

  // লাভের অনুরোধ জমা লাভের হিসাবের বেশি
  allClaimRequests.filter(c => c.status === "pending").forEach(c => {
    const inv = allInvestments.find(i => i.id === c.investmentId);
    if (inv && c.amount > Math.floor(accruedProfit(inv) * 100) / 100 + 0.001)
      add("লাভের অনুরোধ জমা লাভের হিসাবের বেশি", phoneOf(c.userId), c.amount, c.createdAt);
  });

  const badge = $("alertCount");
  badge.textContent = alerts.length ? String(alerts.length) : "";
  badge.classList.toggle("hidden", !alerts.length);
  el.innerHTML = alerts.length ? alerts
    .sort((a, b) => ts(b.createdAt) - ts(a.createdAt))
    .map(a => `<div class="row"><span><b>⚠️ ${esc(a.reason)}</b><br>
      <span class="muted">${esc(a.phone)} · ${fmtDate(a.createdAt)}</span></span><b>${taka(a.amount)}</b></div>`).join("")
    : `<p class="muted">কোনো সতর্কতা নেই।</p>`;
}

// ---------- Plan seats: কাউন্টার ঠিক করা (পুরনো বিনিয়োগের হিসাব বসানো) ----------
window.fixSeats = async planId => {
  const actual = allInvestments.filter(i => i.planId === planId).length;
  const input = prompt(
    `এই প্ল্যানে মোট বিনিয়োগের রেকর্ড ${actual}টি, কাউন্টারে এখন ${planSeats[planId] || 0}।\nসিটের সঠিক সংখ্যা বসান:`,
    String(actual));
  if (input === null) return;
  const count = Math.floor(Number(input));
  if (!(count >= 0)) return toast("সঠিক সংখ্যা দিন।");
  try {
    await db.collection("planSeats").doc(planId).set({ count });
    toast("✅ সিট সংখ্যা আপডেট হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

// ---------- Deposit bKash number (settings/payment) ----------
function renderPaymentSettings() {
  const num = (paymentSettings && paymentSettings.bKash) || DEFAULT_BKASH_NUMBER;
  $("payCurrentNumber").textContent = num +
    (paymentSettings && paymentSettings.bKash ? "" : " (ডিফল্ট, এখনো সেভ করা হয়নি)");
  if (document.activeElement !== $("payBkash")) $("payBkash").value = num;
  if (document.activeElement !== $("payInstructions"))
    $("payInstructions").value = (paymentSettings && paymentSettings.instructions) || "";
}
renderPaymentSettings();
$("paySaveBtn").onclick = async () => {
  const bKash = $("payBkash").value.replace(/\D/g, "");
  const instructions = $("payInstructions").value.trim();
  if (!/^01\d{9}$/.test(bKash)) return toast("সঠিক বিকাশ নম্বর দিন (01 দিয়ে শুরু, মোট ১১ সংখ্যা)।");
  if (instructions.length > 500) return toast("নির্দেশনা সর্বোচ্চ ৫০০ অক্ষর।");
  $("paySaveBtn").disabled = true;
  try {
    await db.collection("settings").doc("payment").set({ bKash, instructions });
    toast("✅ ডিপোজিটের বিকাশ নম্বর সেভ হয়েছে: " + bKash);
  } catch (e) { toast("সমস্যা: " + e.message); }
  finally { $("paySaveBtn").disabled = false; }
};

// ---------- Welcome bonus ----------
function renderBonusCount() {
  const n = allWelcomeRequests.filter(r => r.status === "pending").length
    + allRedeemRequests.filter(r => r.status === "pending").length;
  $("bonusCount").textContent = n ? `(${n})` : "";
}
function renderWelcomeSettings() {
  if (document.activeElement !== $("welcomeAmount"))
    $("welcomeAmount").value = welcomeSettings ? welcomeSettings.amount : "";
  $("welcomeEnabled").checked = !!(welcomeSettings && welcomeSettings.enabled);
}
$("welcomeSaveBtn").onclick = async () => {
  const amount = Number($("welcomeAmount").value);
  if (!(amount >= 0) || amount > 10000) return toast("পরিমাণ ০ থেকে ৳10,000-এর মধ্যে দিন।");
  $("welcomeSaveBtn").disabled = true;
  try {
    await db.collection("settings").doc("welcomeBonus")
      .set({ amount, enabled: $("welcomeEnabled").checked });
    toast("✅ ওয়েলকাম বোনাস সেটিংস সেভ হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
  finally { $("welcomeSaveBtn").disabled = false; }
};
function renderWelcomeRequests() {
  $("welcomeList").innerHTML = allWelcomeRequests.length ? allWelcomeRequests.map(r => `
    <div class="row"><span><b>${taka(r.amount)}</b><br>
      <span class="muted">${esc(r.userPhone || r.userId)} · ${fmtDate(r.createdAt)}</span></span>
      <span>${statusBadge(r.status)}
      ${r.status === "pending" ? `<br><button class="small" onclick="approveWelcome('${r.id}')">Approve</button>
      <button class="small danger" onclick="rejectWelcome('${r.id}')">Reject</button>` : ""}</span></div>`).join("")
    : `<p class="muted">কোনো ওয়েলকাম বোনাসের অনুরোধ নেই।</p>`;
}
window.approveWelcome = async reqId => {
  if (!confirm("ওয়েলকাম বোনাস অনুমোদন দিলে টাকা ইউজারের ব্যালেন্সে যোগ হবে। নিশ্চিত?")) return;
  try {
    await db.runTransaction(async tx => {
      const reqRef = db.collection("welcomeBonusRequests").doc(reqId);
      const reqDoc = await tx.get(reqRef);
      const req = reqDoc.data();
      if (!req || req.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      const userRef = db.collection("users").doc(req.userId);
      const userDoc = await tx.get(userRef);
      if (!userDoc.exists) throw new Error("ইউজার পাওয়া যায়নি।");
      tx.update(reqRef, { status: "approved", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      tx.update(userRef, { balance: (userDoc.data().balance || 0) + req.amount });
      tx.set(db.collection("notifications").doc(), {
        userId: req.userId, title: "ওয়েলকাম বোনাস 🎁",
        message: `${taka(req.amount)} ওয়েলকাম বোনাস আপনার ব্যালেন্সে যোগ হয়েছে।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("✅ ওয়েলকাম বোনাস অনুমোদিত।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};
window.rejectWelcome = async reqId => {
  if (!confirm("ওয়েলকাম বোনাসের অনুরোধ প্রত্যাখ্যান করবেন?")) return;
  try {
    await db.runTransaction(async tx => {
      const reqRef = db.collection("welcomeBonusRequests").doc(reqId);
      const reqDoc = await tx.get(reqRef);
      const req = reqDoc.data();
      if (!req || req.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      tx.update(reqRef, { status: "rejected", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      tx.set(db.collection("notifications").doc(), {
        userId: req.userId, title: "ওয়েলকাম বোনাস প্রত্যাখ্যাত",
        message: "আপনার ওয়েলকাম বোনাসের অনুরোধ প্রত্যাখ্যান করা হয়েছে।",
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("অনুরোধ প্রত্যাখ্যান করা হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

// ---------- Points redeem (১০ পয়েন্ট = ৳10) ----------
// বৈধ চেক-ইন: date সার্ভারের createdAt-এর ঢাকা-তারিখের সঙ্গে মিলতে হবে
// (ভবিষ্যতের তারিখে আগাম চেক-ইন গোনা হয় না)
function isValidCheckin(c) {
  return c.createdAt && c.createdAt.toDate &&
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(c.createdAt.toDate()) === c.date;
}
function checkinCount(uid) { return allCheckins.filter(c => c.uid === uid && isValidCheckin(c)).length; }
function renderRedeemRequests() {
  const el = $("redeemList"); if (!el) return;
  el.innerHTML = allRedeemRequests.length ? allRedeemRequests.map(r => {
    const u = allUsers.find(x => x.id === r.userId);
    const total = checkinCount(r.userId), redeemed = Number((u && u.redeemedPoints) || 0);
    return `<div class="row"><span><b>${r.points} পয়েন্ট = ${taka(r.points)}</b><br>
      <span class="muted">${esc(r.userPhone || r.userId)} · মোট চেক-ইন ${total} · আগের রিডিম ${redeemed} · ব্যবহারযোগ্য ${Math.max(0, total - redeemed)} · ${fmtDate(r.createdAt)}</span></span>
      <span>${statusBadge(r.status)}
      ${r.status === "pending" ? `<br><button class="small" onclick="approveRedeem('${r.id}')">Approve</button>
      <button class="small danger" onclick="rejectRedeem('${r.id}')">Reject</button>` : ""}</span></div>`;
  }).join("") : `<p class="muted">কোনো পয়েন্ট রিডিমের অনুরোধ নেই।</p>`;
}
window.approveRedeem = async reqId => {
  const req0 = allRedeemRequests.find(r => r.id === reqId);
  if (!req0) return;
  // চেক-ইনের সংখ্যা rules দিয়ে গোনা যায় না, তাই approve-এর আগে এখানে
  // তাজা করে গুনে transaction-এর ভেতরে redeemedPoints-এর সঙ্গে মেলানো হয়।
  const snap = await db.collection("checkins").where("uid", "==", req0.userId).get();
  const totalCheckins = snap.docs.filter(d => isValidCheckin(d.data())).length;
  if (!confirm(`${req0.points} পয়েন্টের বদলে ${taka(req0.points)} ব্যালেন্সে যোগ হবে। ইউজারের মোট চেক-ইন ${totalCheckins}টি। নিশ্চিত?`)) return;
  try {
    await db.runTransaction(async tx => {
      const reqRef = db.collection("pointsRedeemRequests").doc(reqId);
      const reqDoc = await tx.get(reqRef);
      const req = reqDoc.data();
      if (!req || req.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      const userRef = db.collection("users").doc(req.userId);
      const userDoc = await tx.get(userRef);
      if (!userDoc.exists) throw new Error("ইউজার পাওয়া যায়নি।");
      const user = userDoc.data();
      const redeemed = Number(user.redeemedPoints || 0);
      if (redeemed + req.points > totalCheckins)
        throw new Error(`পয়েন্ট পর্যাপ্ত নয়: মোট চেক-ইন ${totalCheckins}, আগের রিডিম ${redeemed}, অনুরোধ ${req.points}।`);
      tx.update(reqRef, { status: "approved", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      tx.update(userRef, {
        balance: (user.balance || 0) + req.points,
        redeemedPoints: redeemed + req.points
      });
      tx.set(db.collection("notifications").doc(), {
        userId: req.userId, title: "পয়েন্ট রিডিম অনুমোদিত ✅",
        message: `${req.points} পয়েন্টের বদলে ${taka(req.points)} আপনার ব্যালেন্সে যোগ হয়েছে।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("✅ পয়েন্ট রিডিম অনুমোদিত।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};
window.rejectRedeem = async reqId => {
  if (!confirm("পয়েন্ট রিডিমের অনুরোধ প্রত্যাখ্যান করবেন? পয়েন্ট কাটা হবে না।")) return;
  try {
    await db.runTransaction(async tx => {
      const reqRef = db.collection("pointsRedeemRequests").doc(reqId);
      const reqDoc = await tx.get(reqRef);
      const req = reqDoc.data();
      if (!req || req.status !== "pending") throw new Error("এই অনুরোধ আর পেন্ডিং নেই।");
      tx.update(reqRef, { status: "rejected", reviewedAt: firebase.firestore.FieldValue.serverTimestamp() });
      tx.set(db.collection("notifications").doc(), {
        userId: req.userId, title: "পয়েন্ট রিডিম প্রত্যাখ্যাত",
        message: `${req.points} পয়েন্ট রিডিমের অনুরোধ প্রত্যাখ্যান করা হয়েছে। পয়েন্ট কাটা হয়নি।`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    toast("অনুরোধ প্রত্যাখ্যান করা হয়েছে।");
  } catch (e) { toast("সমস্যা: " + e.message); }
};

// ---------- Live support chat ----------
function renderThreads() {
  const byUser = {};
  // allMessages নতুন থেকে পুরনো: প্রথম দেখাটাই থ্রেডের শেষ মেসেজ
  allMessages.forEach(m => { if (!byUser[m.userId]) byUser[m.userId] = { last: m, count: 0 }; byUser[m.userId].count++; });
  const threads = Object.values(byUser)
    .sort((a, b) => (b.last.createdAt?.toMillis?.() || 0) - (a.last.createdAt?.toMillis?.() || 0));
  const waiting = threads.filter(t => t.last.sender === "user").length;
  const badge = $("supportCount");
  badge.textContent = waiting ? String(waiting) : "";
  badge.classList.toggle("hidden", !waiting);
  $("threadList").innerHTML = threads.length ? threads.map(t => {
    const u = allUsers.find(x => x.id === t.last.userId);
    const who = u ? `${esc(u.name || "")} · ${esc(u.phone || "")}` : esc(t.last.userPhone || t.last.userId);
    return `<div class="row"><span><b>${who}</b> ${t.last.sender === "user" ? '<span class="badge pending">উত্তর বাকি</span>' : ""}<br>
      <span class="muted">${t.last.sender === "admin" ? "আপনি: " : ""}${esc(t.last.text.slice(0, 80))} · ${fmtDate(t.last.createdAt)} · মোট ${t.count}টি মেসেজ</span></span>
      <button class="small outline" onclick="openThread('${t.last.userId}')">খুলুন</button></div>`;
  }).join("") : `<p class="muted">কোনো সাপোর্ট মেসেজ নেই।</p>`;
  if (openThreadUid) renderAdminChat();
}
window.openThread = uid => {
  openThreadUid = uid;
  const u = allUsers.find(x => x.id === uid);
  $("threadTitle").textContent = "থ্রেড: " + (u ? `${u.name || ""} · ${u.phone || ""}` : uid);
  $("threadCard").classList.remove("hidden");
  renderAdminChat();
};
function renderAdminChat() {
  const el = $("adminChatList"); if (!el || !openThreadUid) return;
  const msgs = allMessages.filter(m => m.userId === openThreadUid)
    .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
  el.innerHTML = msgs.length ? msgs.map(m =>
    `<div class="chat-msg ${m.sender === "admin" ? "me" : "them"}">${esc(m.text)}<span class="chat-time">${m.sender === "admin" ? "অ্যাডমিন · " : ""}${fmtDate(m.createdAt)}</span></div>`
  ).join("") : `<p class="muted">কোনো মেসেজ নেই।</p>`;
  el.scrollTop = el.scrollHeight;
}
$("adminChatSendBtn").onclick = async () => {
  const text = $("adminChatInput").value.trim();
  if (!openThreadUid) return toast("আগে একটি থ্রেড খুলুন।");
  if (!text) return toast("উত্তর লিখুন।");
  $("adminChatSendBtn").disabled = true;
  try {
    const uDoc = await db.collection("users").doc(openThreadUid).get();
    if (!uDoc.exists) throw new Error("ইউজার পাওয়া যায়নি।");
    await db.collection("messages").add({
      userId: openThreadUid, userPhone: uDoc.data().phone || "", sender: "admin", text,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    $("adminChatInput").value = "";
  } catch (e) { toast("সমস্যা: " + e.message); }
  finally { $("adminChatSendBtn").disabled = false; }
};
