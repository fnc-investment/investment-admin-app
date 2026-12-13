// Admin App — Investment System
// অ্যাডমিন যাচাই: admins/{uid} ডকুমেন্ট থাকলেই অ্যাডমিন (UID-based)।
"use strict";
const $ = id => document.getElementById(id);
const REFERRAL_BONUS_PERCENT = 5; // রেফার করা ইউজারের অনুমোদিত ডিপোজিটের ৫%
let unsubs = [], allUsers = [], allDeposits = [], allWithdrawals = [], allPlans = [];

function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 3400); }
function taka(n) { return "৳" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 }); }
function phoneToEmail(phone) { return phone.replace(/\D/g, "") + "@investment.local"; }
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
  ["dashboard","users","deposits","withdrawals","plans","notify"]
    .forEach(t => $("tab-" + t).classList.toggle("hidden", t !== b.dataset.tab));
});

// ---------- Auth (admin only) ----------
$("authBtn").onclick = async () => {
  $("authError").textContent = "";
  try { await auth.signInWithEmailAndPassword(phoneToEmail($("phoneInput").value.trim()), $("passwordInput").value); }
  catch (e) { $("authError").textContent = "লগইন ব্যর্থ: নম্বর বা পাসওয়ার্ড ভুল।"; }
};
$("logoutBtn").onclick = () => auth.signOut();

auth.onAuthStateChanged(async user => {
  unsubs.forEach(u => u()); unsubs = [];
  if (!user) { showApp(false); return; }
  const adminDoc = await db.collection("admins").doc(user.uid).get();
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
    allUsers = s.docs.map(d => ({ id: d.id, ...d.data() })); renderUsers(); renderStats(); renderNoticeTargets();
  }));
  unsubs.push(db.collection("deposits").orderBy("createdAt", "desc").onSnapshot(s => {
    allDeposits = s.docs.map(d => ({ id: d.id, ...d.data() })); renderDeposits(); renderStats();
  }));
  unsubs.push(db.collection("withdrawals").orderBy("createdAt", "desc").onSnapshot(s => {
    allWithdrawals = s.docs.map(d => ({ id: d.id, ...d.data() })); renderWithdrawals(); renderStats();
  }));
  unsubs.push(db.collection("plans").orderBy("createdAt", "desc").onSnapshot(s => {
    allPlans = s.docs.map(d => ({ id: d.id, ...d.data() })); renderPlans();
  }));
  unsubs.push(db.collection("investments").where("status", "==", "active").onSnapshot(s => {
    $("sActiveInv").textContent = s.size;
  }));
}

function renderStats() {
  $("sUsers").textContent = allUsers.length;
  $("sDeposits").textContent = taka(allDeposits.filter(d => d.status === "approved").reduce((s, d) => s + d.amount, 0));
  $("sWithdrawals").textContent = taka(allWithdrawals.filter(w => w.status === "approved").reduce((s, w) => s + w.amount, 0));
  const pd = allDeposits.filter(d => d.status === "pending").length;
  const pw = allWithdrawals.filter(w => w.status === "pending").length;
  $("sPendDep").textContent = pd; $("sPendWd").textContent = pw;
  $("depCount").textContent = pd ? `(${pd})` : ""; $("wdCount").textContent = pw ? `(${pw})` : "";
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
  await db.collection("users").doc(uid).update({ status: status === "blocked" ? "active" : "blocked" });
  toast(status === "blocked" ? "ইউজার আনব্লক হয়েছে।" : "ইউজার ব্লক হয়েছে।");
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
  return `<span class="badge ${s}">${{ pending: "পেন্ডিং", approved: "অনুমোদিত", rejected: "প্রত্যাখ্যাত" }[s] || s}</span>`;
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
  if (!confirm("TrxID, পরিমাণ ও প্রাপক নম্বর যাচাই করেছেন তো? অনুমোদন দিলে ব্যালেন্স যোগ হবে।")) return;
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
            referrerId: user.referredBy, referredUserId: dep.userId, depositId: depId,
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
  const dep = allDeposits.find(d => d.id === depId);
  await db.collection("deposits").doc(depId).update({
    status: "rejected", reviewedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  if (dep) await db.collection("notifications").add({
    userId: dep.userId, title: "ডিপোজিট প্রত্যাখ্যাত",
    message: `${taka(dep.amount)} ডিপোজিট অনুরোধ (TrxID: ${dep.trxId}) প্রত্যাখ্যান করা হয়েছে। সঠিক তথ্য দিয়ে আবার চেষ্টা করুন।`,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  toast("ডিপোজিট প্রত্যাখ্যান করা হয়েছে।");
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

// ---------- Plans ----------
$("planSaveBtn").onclick = async () => {
  const data = {
    name: $("planName").value.trim(),
    profitPercent: Number($("planPercent").value),
    profitPeriod: $("planPeriod").value,
    minAmount: Number($("planMin").value),
    maxAmount: Number($("planMax").value),
    durationDays: Number($("planDuration").value)
  };
  if (!data.name || !(data.profitPercent >= 0) || !data.minAmount || !data.maxAmount || !data.durationDays)
    return toast("সব ঘর সঠিকভাবে পূরণ করুন।");
  if (data.minAmount > data.maxAmount) return toast("সর্বনিম্ন পরিমাণ সর্বোচ্চের বেশি হতে পারে না।");
  const id = $("planId").value;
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
};
$("planCancelBtn").onclick = resetPlanForm;
function resetPlanForm() {
  $("planId").value = ""; $("planFormTitle").textContent = "নতুন প্ল্যান";
  ["planName","planPercent","planMin","planMax","planDuration"].forEach(i => $(i).value = "");
  $("planCancelBtn").classList.add("hidden");
}
window.editPlan = id => {
  const p = allPlans.find(x => x.id === id); if (!p) return;
  $("planId").value = id; $("planFormTitle").textContent = "প্ল্যান এডিট: " + p.name;
  $("planName").value = p.name; $("planPercent").value = p.profitPercent;
  $("planPeriod").value = p.profitPeriod; $("planMin").value = p.minAmount;
  $("planMax").value = p.maxAmount; $("planDuration").value = p.durationDays;
  $("planCancelBtn").classList.remove("hidden");
  document.querySelector('[data-tab="plans"]').click();
};
window.togglePlan = async (id, status) => {
  await db.collection("plans").doc(id).update({ status: status === "active" ? "off" : "active" });
  toast(status === "active" ? "প্ল্যান বন্ধ করা হয়েছে।" : "প্ল্যান চালু করা হয়েছে।");
};
function renderPlans() {
  const periodBn = { daily: "প্রতিদিন", weekly: "প্রতি সপ্তাহে", monthly: "প্রতি মাসে" };
  $("planList").innerHTML = allPlans.length ? allPlans.map(p => `
    <div class="row"><span><b>${esc(p.name)}</b><br>
      <span class="muted">${p.profitPercent}% (${periodBn[p.profitPeriod]}) · ${taka(p.minAmount)}–${taka(p.maxAmount)} · ${p.durationDays} দিন</span></span>
      <span><span class="badge ${p.status === "active" ? "active" : "off"}">${p.status === "active" ? "চালু" : "বন্ধ"}</span><br>
      <button class="small outline" onclick="editPlan('${p.id}')">এডিট</button>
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
  await db.collection("notifications").add({
    userId: $("noticeTarget").value, title, message,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  $("noticeTitle").value = ""; $("noticeMsg").value = "";
  toast("✅ নোটিফিকেশন পাঠানো হয়েছে।");
};
