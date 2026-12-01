import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "./api.js";

const SPRINT_TEMPLATES = [
  { title: "Draft sprint backlog & priorities", priority: "high" },
  { title: "Run integration tests & review PRs", priority: "medium" },
  { title: "Verify staging health before release", priority: "high" },
];

export default function App() {
  // Access token kept strictly in memory (never localStorage) to prevent XSS token theft
  const [accessToken, setAccessToken] = useState(null);
  const [user, setUser] = useState(null);
  const [flags, setFlags] = useState({});
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });

  const [tasks, setTasks] = useState([]);
  const [taskLimit, setTaskLimit] = useState(3);
  const [newTask, setNewTask] = useState({ title: "", priority: "medium" });
  const [statusFilter, setStatusFilter] = useState("");

  const [plans, setPlans] = useState([]);
  const [orders, setOrders] = useState([]);
  const [feedbackForm, setFeedbackForm] = useState({ rating: 5, stuckArea: "none", comment: "" });
  const [adminFeedback, setAdminFeedback] = useState([]);
  const [adminFlags, setAdminFlags] = useState([]);

  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");
  const [booting, setBooting] = useState(true);

  const loadWorkspace = useCallback(async (token, currentUser) => {
    const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
    const [tasksRes, plansRes, ordersRes] = await Promise.all([
      apiFetch(`/api/v1/tasks${query}`, { token }),
      apiFetch("/api/v1/billing/plans"),
      apiFetch("/api/v1/billing/orders", { token }),
    ]);

    if (tasksRes.ok) {
      setTasks(tasksRes.data || []);
      setTaskLimit(tasksRes.limit);
    }
    if (plansRes.ok) setPlans(plansRes.data || []);
    if (ordersRes.ok) setOrders(ordersRes.data || []);

    if (currentUser?.role === "admin" || currentUser?.role === "moderator") {
      const fbRes = await apiFetch("/api/v1/feedback", { token });
      if (fbRes.ok) setAdminFeedback(fbRes.data || []);
    }
    if (currentUser?.role === "admin") {
      const flRes = await apiFetch("/api/v1/admin/flags", { token });
      if (flRes.ok) setAdminFlags(flRes.data || []);
    }
  }, [statusFilter]);

  // Silent session restore using httpOnly refresh cookie
  useEffect(() => {
    async function restore() {
      const params = new URLSearchParams(window.location.search);
      if (params.get("billing") === "success") {
        setBanner("Payment checkout completed! Waiting for verified Stripe webhook to activate Pro.");
      } else if (params.get("billing") === "cancelled") {
        setBanner("Checkout cancelled — your order remains pending.");
      }

      const res = await apiFetch("/api/v1/auth/refresh", { method: "POST" });
      if (res.ok && res.data?.accessToken) {
        setAccessToken(res.data.accessToken);
        setUser(res.data.user);
        setFlags(res.data.flags || {});
      }
      setBooting(false);
    }
    void restore();
  }, []);

  useEffect(() => {
    if (accessToken && user) {
      void loadWorkspace(accessToken, user);
    }
  }, [accessToken, user, loadWorkspace]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setError("");
    const endpoint = authMode === "register" ? "/api/v1/auth/register" : "/api/v1/auth/login";
    const body =
      authMode === "register"
        ? authForm
        : { email: authForm.email, password: authForm.password };

    const res = await apiFetch(endpoint, { method: "POST", body });
    if (!res.ok) {
      setError(res.error?.message || "Authentication failed");
      return;
    }

    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
    setFlags(res.data.flags || {});
    setBanner(`Welcome, ${res.data.user.name}!`);
  }

  async function handleLogout() {
    await apiFetch("/api/v1/auth/logout", { method: "POST", token: accessToken });
    setAccessToken(null);
    setUser(null);
    setTasks([]);
    setOrders([]);
    setBanner("Signed out securely.");
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    setError("");
    const res = await apiFetch("/api/v1/tasks", {
      method: "POST",
      token: accessToken,
      body: newTask,
    });
    if (!res.ok) {
      setError(res.error?.message || "Could not create task");
      return;
    }
    setNewTask({ title: "", priority: "medium" });
    await loadWorkspace(accessToken, user);
  }

  async function handleApplyTemplate(tpl) {
    setError("");
    const res = await apiFetch("/api/v1/tasks", {
      method: "POST",
      token: accessToken,
      body: { title: tpl.title, priority: tpl.priority },
    });
    if (!res.ok) {
      setError(res.error?.message || "Could not create template task");
      return;
    }
    await loadWorkspace(accessToken, user);
  }

  async function handleCycleStatus(task) {
    const order = ["pending", "in-progress", "completed"];
    const next = order[(order.indexOf(task.status) + 1) % order.length];
    await apiFetch(`/api/v1/tasks/${task._id}`, {
      method: "PATCH",
      token: accessToken,
      body: { status: next },
    });
    await loadWorkspace(accessToken, user);
  }

  async function handleDeleteTask(id) {
    await apiFetch(`/api/v1/tasks/${id}`, { method: "DELETE", token: accessToken });
    await loadWorkspace(accessToken, user);
  }

  async function handleUpgrade(planId) {
    setError("");
    const orderRes = await apiFetch("/api/v1/billing/orders", {
      method: "POST",
      token: accessToken,
      body: { planId },
    });
    if (!orderRes.ok) {
      setError(orderRes.error?.message || "Order creation failed");
      return;
    }
    const checkoutRes = await apiFetch(
      `/api/v1/billing/orders/${orderRes.data._id}/checkout`,
      { method: "POST", token: accessToken }
    );
    if (!checkoutRes.ok) {
      setError(checkoutRes.error?.message || "Checkout session creation failed");
      await loadWorkspace(accessToken, user);
      return;
    }
    window.location.href = checkoutRes.data.checkoutUrl;
  }

  async function handleRefund(orderId) {
    setError("");
    const res = await apiFetch(`/api/v1/billing/orders/${orderId}/refund`, {
      method: "POST",
      token: accessToken,
    });
    if (!res.ok) {
      setError(res.error?.message || "Refund failed");
      return;
    }
    const meRes = await apiFetch("/api/v1/auth/me", { token: accessToken });
    if (meRes.ok) setUser(meRes.data.user);
    setBanner("Order refunded and plan reverted to Free.");
    await loadWorkspace(accessToken, user);
  }

  async function handleFeedbackSubmit(e) {
    e.preventDefault();
    setError("");
    const res = await apiFetch("/api/v1/feedback", {
      method: "POST",
      token: accessToken,
      body: { ...feedbackForm, rating: Number(feedbackForm.rating) },
    });
    if (!res.ok) {
      setError(res.error?.message || "Feedback failed");
      return;
    }
    setFeedbackForm({ rating: 5, stuckArea: "none", comment: "" });
    setBanner("Thank you! Your tester feedback has been logged.");
  }

  async function handleFlagRolloutChange(key, rolloutPercentage) {
    await apiFetch(`/api/v1/admin/flags/${key}`, {
      method: "PATCH",
      token: accessToken,
      body: { rolloutPercentage: Number(rolloutPercentage) },
    });
    await loadWorkspace(accessToken, user);
  }

  if (booting) {
    return <div style={{ fontFamily: "system-ui, sans-serif", padding: 40 }}>Loading TaskFlow Pro...</div>;
  }

  if (!user) {
    return (
      <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 440, margin: "60px auto", padding: 24, background: "#fff", borderRadius: 12, border: "1px solid #e2e8f0" }}>
        <h1 style={{ marginTop: 0 }}>TaskFlow Pro</h1>
        <p style={{ color: "#64748b", fontSize: 14 }}>
          Sprint workspace with server-enforced auth, RBAC, and Stripe test-mode billing.
        </p>

        {error && <div style={{ padding: 10, background: "#fef2f2", color: "#991b1b", borderRadius: 8, marginBottom: 12, fontSize: 13 }}>{error}</div>}
        {banner && <div style={{ padding: 10, background: "#eff6ff", color: "#1e40af", borderRadius: 8, marginBottom: 12, fontSize: 13 }}>{banner}</div>}

        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <button type="button" onClick={() => setAuthMode("login")} style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", background: authMode === "login" ? "#4f46e5" : "#fff", color: authMode === "login" ? "#fff" : "#0f172a", cursor: "pointer" }}>
            Sign In
          </button>
          <button type="button" onClick={() => setAuthMode("register")} style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", background: authMode === "register" ? "#4f46e5" : "#fff", color: authMode === "register" ? "#fff" : "#0f172a", cursor: "pointer" }}>
            Register
          </button>
        </div>

        <form onSubmit={handleAuthSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {authMode === "register" && (
            <input
              type="text"
              placeholder="Full name"
              value={authForm.name}
              onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
              required
              style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
            />
          )}
          <input
            type="email"
            placeholder="Email address"
            value={authForm.email}
            onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
            required
            style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
          />
          <input
            type="password"
            placeholder="Password (min 8 chars, upper+lower+digit)"
            value={authForm.password}
            onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
            required
            style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
          />
          <button type="submit" style={{ padding: 10, borderRadius: 6, border: "none", background: "#4f46e5", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
            {authMode === "register" ? "Create Account" : "Sign In"}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 920, margin: "32px auto", padding: "0 20px", color: "#0f172a" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 16, borderBottom: "1px solid #e2e8f0" }}>
        <div>
          <h1 style={{ margin: 0 }}>TaskFlow Pro</h1>
          <div style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>
            Signed in as <strong>{user.name}</strong> ({user.email}) · Role: <strong>{user.role}</strong> · Plan:{" "}
            <strong style={{ color: user.plan === "pro" ? "#059669" : "#b45309" }}>{user.plan.toUpperCase()}</strong>
          </div>
        </div>
        <button type="button" onClick={handleLogout} style={{ padding: "8px 14px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", cursor: "pointer" }}>
          Logout
        </button>
      </header>

      {error && <div style={{ marginTop: 14, padding: 12, background: "#fef2f2", color: "#991b1b", borderRadius: 8 }}>{error}</div>}
      {banner && <div style={{ marginTop: 14, padding: 12, background: "#eff6ff", color: "#1e40af", borderRadius: 8 }}>{banner}</div>}

      {/* Stretch Goal: 50% Rollout Feature Flag */}
      {flags.sprint_templates && (
        <section style={{ marginTop: 20, padding: 16, background: "#eef2ff", border: "1px solid #c7d2fe", borderRadius: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Quick Sprint Templates</h2>
            <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: "#4f46e5", color: "#fff" }}>
              BETA · 50% COHORT
            </span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            {SPRINT_TEMPLATES.map((tpl) => (
              <button key={tpl.title} type="button" onClick={() => handleApplyTemplate(tpl)} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid #a5b4fc", background: "#fff", cursor: "pointer", fontSize: 13 }}>
                + {tpl.title}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Task Workspace */}
      <section style={{ marginTop: 20, padding: 18, background: "#fff", borderRadius: 10, border: "1px solid #e2e8f0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>
            Tasks ({tasks.length}{taskLimit ? ` / ${taskLimit} Free Limit` : " · Unlimited Pro"})
          </h2>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ padding: 6, borderRadius: 6, border: "1px solid #cbd5e1" }}>
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="in-progress">In Progress</option>
            <option value="completed">Completed</option>
          </select>
        </div>

        <form onSubmit={handleCreateTask} style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <input
            type="text"
            placeholder="New sprint task..."
            value={newTask.title}
            onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
            required
            style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
          />
          <select value={newTask.priority} onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <button type="submit" style={{ padding: "8px 16px", borderRadius: 6, border: "none", background: "#4f46e5", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
            Add Task
          </button>
        </form>

        <ul style={{ listStyle: "none", padding: 0, marginTop: 16 }}>
          {tasks.map((task) => (
            <li key={task._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderTop: "1px solid #f1f5f9" }}>
              <div>
                <strong style={{ textDecoration: task.status === "completed" ? "line-through" : "none" }}>{task.title}</strong>
                <div style={{ fontSize: 12, color: "#64748b" }}>
                  Status: {task.status} · Priority: {task.priority}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => handleCycleStatus(task)} style={{ padding: "5px 10px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", cursor: "pointer" }}>
                  Next Status
                </button>
                <button type="button" onClick={() => handleDeleteTask(task._id)} style={{ padding: "5px 10px", borderRadius: 6, border: "none", background: "#fee2e2", color: "#991b1b", cursor: "pointer" }}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Billing & Stripe Test Mode */}
      <section style={{ marginTop: 20, padding: 18, background: "#fff", borderRadius: 10, border: "1px solid #e2e8f0" }}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Pro Plan &amp; Billing (Stripe Test Mode)</h2>
        {user.plan === "free" ? (
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {plans.map((p) => (
              <div key={p.id} style={{ flex: 1, minWidth: 220, padding: 14, border: "1px solid #e2e8f0", borderRadius: 8 }}>
                <strong>{p.name}</strong>
                <div style={{ fontSize: 20, fontWeight: 700, margin: "6px 0" }}>${(p.unitAmount / 100).toFixed(2)}</div>
                <button type="button" onClick={() => handleUpgrade(p.id)} style={{ padding: "7px 14px", borderRadius: 6, border: "none", background: "#059669", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
                  Upgrade via Stripe Test
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ color: "#059669", fontWeight: 600 }}>You are on TaskFlow PRO — unlimited tasks unlocked!</p>
        )}

        {orders.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <h3 style={{ fontSize: 14, marginBottom: 6 }}>Order History</h3>
            {orders.map((o) => (
              <div key={o._id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderTop: "1px solid #f1f5f9", fontSize: 13 }}>
                <span>{o.planId} — ${(o.amount / 100).toFixed(2)} — Status: <strong>{o.status}</strong></span>
                {o.status === "paid" && (
                  <button type="button" onClick={() => handleRefund(o._id)} style={{ padding: "3px 8px", borderRadius: 4, border: "none", background: "#fee2e2", color: "#991b1b", cursor: "pointer" }}>
                    Refund
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* External Tester Feedback Box */}
      <section style={{ marginTop: 20, padding: 18, background: "#fff", borderRadius: 10, border: "1px solid #e2e8f0" }}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Tester Feedback</h2>
        <form onSubmit={handleFeedbackSubmit} style={{ display: "grid", gap: 10 }}>
          <div style={{ display: "flex", gap: 10 }}>
            <select value={feedbackForm.rating} onChange={(e) => setFeedbackForm({ ...feedbackForm, rating: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}>
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={r}>Rating: {r}/5</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Where did you get stuck? (e.g. signup, checkout, tasks)"
              value={feedbackForm.stuckArea}
              onChange={(e) => setFeedbackForm({ ...feedbackForm, stuckArea: e.target.value })}
              style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
            />
          </div>
          <textarea
            rows={2}
            placeholder="Share honest feedback..."
            value={feedbackForm.comment}
            onChange={(e) => setFeedbackForm({ ...feedbackForm, comment: e.target.value })}
            required
            style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
          />
          <button type="submit" style={{ justifySelf: "start", padding: "8px 16px", borderRadius: 6, border: "none", background: "#0f172a", color: "#fff", cursor: "pointer" }}>
            Submit Feedback
          </button>
        </form>
      </section>

      {/* Admin / Moderator Panel */}
      {(user.role === "admin" || user.role === "moderator") && (
        <section style={{ marginTop: 20, padding: 18, background: "#fff", borderRadius: 10, border: "1px solid #e2e8f0" }}>
          <h2 style={{ marginTop: 0, fontSize: 18 }}>Staff Triage &amp; Feature Flags</h2>
          {user.role === "admin" && adminFlags.map((fl) => (
            <div key={fl.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0" }}>
              <span>Flag <strong>{fl.key}</strong> ({fl.rolloutPercentage}% rollout)</span>
              <div style={{ display: "flex", gap: 6 }}>
                {[0, 50, 100].map((pct) => (
                  <button key={pct} type="button" onClick={() => handleFlagRolloutChange(fl.key, pct)} style={{ padding: "4px 8px", borderRadius: 4, border: "1px solid #cbd5e1", background: fl.rolloutPercentage === pct ? "#4f46e5" : "#fff", color: fl.rolloutPercentage === pct ? "#fff" : "#0f172a", cursor: "pointer" }}>
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          ))}
          <h3 style={{ fontSize: 14 }}>Submitted Tester Feedback ({adminFeedback.length})</h3>
          {adminFeedback.map((fb) => (
            <div key={fb._id} style={{ padding: "6px 0", borderTop: "1px solid #f1f5f9", fontSize: 13 }}>
              <strong>{fb.rating}/5</strong> ({fb.stuckArea}) — {fb.comment} <em>by {fb.userId?.email}</em>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
