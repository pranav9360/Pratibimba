import axios from "axios";
import { toast } from "sonner";
import { REQUEST_TIMEOUT_MS, handleUnauthorized } from "./request-errors";

const api = axios.create({
  timeout: REQUEST_TIMEOUT_MS,
  baseURL:
    import.meta.env.VITE_API_URL || "https://pratibimba-backend-final.onrender.com/api/v1",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

type Delivery = { queued: number; sent: number; failed: number; receipt?: string };

function showDelivery(result: Delivery, id?: string | number) {
  const { queued, sent, failed } = result;
  const counts = [
    queued > 0 && queued + " queued",
    sent > 0 && sent + " accepted by the mail server",
    failed > 0 && failed + " failed or missing recipient",
  ].filter(Boolean);
  if (!counts.length) return;
  return toast(failed ? sent ? "Audit email partially sent" : "Audit email needs attention"
    : queued ? "Audit email queued" : "Audit email sent", {
    id, description: counts.join(" · "), duration: Infinity,
    action: { label: "OK", onClick: () => {} },
  });
}

async function followDelivery(receipt: string, id: string | number, remaining = 12) {
  if (remaining <= 0 || !toast.getToasts().some(item => item.id === id && !("dismiss" in item && item.dismiss))) return;
  try {
    const response = await api.get("/audit-notifications/receipts/" + receipt);
    const result: Delivery = response.data.data;
    if (!toast.getToasts().some(item => item.id === id && !("dismiss" in item && item.dismiss))) return;
    showDelivery(result, id);
    if (result.queued) window.setTimeout(() => void followDelivery(receipt, id, remaining - 1), 5000);
  } catch { /* Keep the last known state visible if the status request fails. */ }
}

api.interceptors.response.use(response => {
  const header = response.headers["x-pratibimba-notification"];
  if (typeof header === "string") {
    try {
      const result: Delivery = JSON.parse(header);
      const id = showDelivery(result);
      if (id !== undefined && result.receipt && result.queued) {
        const receipt = result.receipt;
        window.setTimeout(() => void followDelivery(receipt, id), 5000);
      }
    } catch { /* A malformed notification header must not affect the action result. */ }
  }
  return response;
}, error => {
  handleUnauthorized(error?.response?.status, error?.config?.url);
  return Promise.reject(error);
});

export default api;
