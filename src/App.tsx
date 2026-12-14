import { FormEvent, useEffect, useMemo, useRef, useState } from "react"
import {
  Activity,
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  CircleAlert,
  Clock3,
  CreditCard,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  Send,
  Server,
  Ticket,
  Trash2,
  Undo2,
  X,
  Zap,
} from "lucide-react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  api,
  ApiError,
  DEMO_ACCOUNT,
  DEMO_BUYER_COUNT,
  getSession,
  onSessionChange,
  TRANSIENT_STATUSES,
  type EventItem,
  type Instance,
  type Order,
  type OrderStatus,
  type Session,
} from "./api"

type Page = "events" | "orders" | "demo"

// Tạm ẩn trang Demo Load Balancing để thử tay các ca tranh vé. Đổi thành true để hiện lại.
const SHOW_DEMO_PAGE = false
type RequestLog = Instance & {
  id: number
  time: string
  status: "Thành công" | "Lỗi"
  latency: number
}

const money = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
})
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
})

function Button({
  children,
  className = "",
  variant = "primary",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger"
}) {
  const styles =
    variant === "primary"
      ? "bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm shadow-indigo-200"
      : variant === "danger"
        ? "border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
  return (
    <button
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${styles} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

function EventCard({ event, onBuy }: { event: EventItem; onBuy: () => void }) {
  const sold = event.total - event.remaining
  const progress = Math.max(0, Math.min(100, (sold / event.total) * 100))
  return (
    <article className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.03)] transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-lg hover:shadow-slate-200/50">
      <div className="mb-5 flex items-start justify-between">
        <span className="rounded-lg bg-indigo-50 p-2.5 text-indigo-600">
          <Ticket size={20} />
        </span>
        {event.name.startsWith("Flash Sale") && (
          <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-700">
            <Zap size={12} fill="currentColor" /> Flash sale
          </span>
        )}
      </div>
      <h3 className="min-h-14 text-lg font-bold leading-7 text-slate-900">
        {event.name}
      </h3>
      <div className="mt-4 space-y-2.5 text-sm text-slate-500">
        <p className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 shrink-0 text-slate-400" size={16} />
          <span>{dateFormat.format(new Date(event.date))}</span>
        </p>
        <p className="flex items-start gap-2">
          <MapPin className="mt-0.5 shrink-0 text-slate-400" size={16} />
          <span>{event.venue}</span>
        </p>
      </div>
      <div className="mt-5 border-t border-slate-100 pt-4">
        <p className="text-xl font-extrabold tracking-tight text-indigo-600">
          {money.format(event.price)}
        </p>
        <div className="mt-4 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-600">
            Còn {event.remaining} / {event.total} vé
          </span>
          <span className="text-slate-400">{Math.round(progress)}% đã bán</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full ${
              event.remaining < 10 ? "bg-amber-500" : "bg-indigo-500"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      <Button
        className="mt-5 w-full"
        disabled={event.remaining === 0}
        onClick={onBuy}
      >
        {event.remaining === 0 ? "Hết vé" : "Mua vé"}
      </Button>
    </article>
  )
}

function useSession() {
  const [session, setSessionState] = useState<Session | null>(getSession)
  useEffect(() => onSessionChange(setSessionState), [])
  return session
}

/** Polling một đơn mỗi 1 giây khi đơn đang chờ service khác xử lý. */
function useOrderPolling(
  order: Order | null,
  setOrder: (order: Order) => void,
  onError: (message: string) => void,
) {
  useEffect(() => {
    if (!order || !TRANSIENT_STATUSES.includes(order.status)) return
    const timer = window.setInterval(() => {
      api
        .getOrder(order.orderId)
        .then(setOrder)
        .catch(() => onError("Không thể cập nhật trạng thái đơn hàng."))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [order?.orderId, order?.status])
}

const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Đang giữ vé",
  CONFIRMED: "Đã giữ vé, chờ thanh toán",
  FAILED: "Hết vé",
  PAYING: "Đang thanh toán",
  PAID: "Đã thanh toán",
  CANCELLED: "Đã hủy",
  REFUNDING: "Đang hoàn tiền",
  REFUNDED: "Đã trả vé, đã hoàn tiền",
}

function StatusBadge({ status }: { status: OrderStatus }) {
  const tone =
    status === "PAID"
      ? "bg-emerald-50 text-emerald-700"
      : status === "CONFIRMED"
        ? "bg-indigo-50 text-indigo-700"
        : TRANSIENT_STATUSES.includes(status)
          ? "bg-amber-50 text-amber-700"
          : status === "FAILED"
            ? "bg-rose-50 text-rose-700"
            : "bg-slate-100 text-slate-600"
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      {TRANSIENT_STATUSES.includes(status) && (
        <RefreshCw className="animate-spin" size={12} />
      )}
      {statusLabels[status]}
    </span>
  )
}

/** Nút thao tác theo trạng thái đơn: thanh toán, hủy đơn, trả vé. */
function OrderActions({
  order,
  onChange,
  onError,
}: {
  order: Order
  onChange: (order: Order) => void
  onError: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  async function run(action: () => Promise<Order>) {
    setBusy(true)
    onError("")
    try {
      onChange(await action())
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Không thể thực hiện thao tác.")
    } finally {
      setBusy(false)
    }
  }
  if (order.status === "CONFIRMED") {
    return (
      <div className="flex flex-wrap justify-center gap-2">
        <Button disabled={busy} onClick={() => run(() => api.payOrder(order.orderId))}>
          <CreditCard size={16} /> Thanh toán
        </Button>
        <Button
          variant="danger"
          disabled={busy}
          onClick={() => run(() => api.cancelOrder(order.orderId))}
        >
          <X size={16} /> Hủy đơn
        </Button>
      </div>
    )
  }
  if (order.status === "PAID") {
    return (
      <Button
        variant="danger"
        disabled={busy}
        onClick={() => run(() => api.cancelOrder(order.orderId))}
      >
        <Undo2 size={16} /> Trả vé
      </Button>
    )
  }
  return null
}

function OrderInfo({ order }: { order: Order }) {
  const rows: [string, string][] = [
    ["Mã đơn hàng", order.orderId],
    ["Giữ vé bởi", order.instanceId],
  ]
  if (order.amount != null) rows.push(["Số tiền", money.format(order.amount)])
  if (order.paidBy) rows.push(["Thanh toán bởi", order.paidBy])
  if (order.refundedBy) rows.push(["Hoàn tiền bởi", order.refundedBy])
  return (
    <div className="mx-auto mt-6 max-w-sm rounded-xl bg-slate-50 px-4 py-3 text-left text-xs text-slate-500">
      {rows.map(([label, value], index) => (
        <div key={label} className={`flex justify-between gap-4 ${index ? "mt-2" : ""}`}>
          <span>{label}</span>
          <strong className="truncate font-mono text-slate-700">{value}</strong>
        </div>
      ))}
    </div>
  )
}

function OrderResult({ order }: { order: Order }) {
  const content: Record<OrderStatus, { title: string; text: string; tone: "spin" | "ok" | "bad" | "info" }> = {
    PENDING: { title: "Đang xử lý đơn hàng", text: "Hệ thống đang kiểm tra và giữ vé cho bạn.", tone: "spin" },
    CONFIRMED: { title: "Đã giữ vé", text: "Thanh toán để hoàn tất, hoặc hủy đơn để trả lại vé.", tone: "ok" },
    FAILED: { title: "Rất tiếc, vé đã hết trong lúc bạn đặt", text: "Đơn hàng không bị tính phí.", tone: "bad" },
    PAYING: { title: "Đang thanh toán", text: "Dịch vụ thanh toán đang xử lý (khoảng 2-3 giây).", tone: "spin" },
    PAID: { title: "Thanh toán thành công", text: "Vé đã được thêm vào mục Vé của tôi.", tone: "ok" },
    CANCELLED: { title: "Đã hủy đơn", text: "Vé đã được trả lại cho sự kiện.", tone: "info" },
    REFUNDING: { title: "Đang hoàn tiền", text: "Dịch vụ hoàn tiền đang xử lý (khoảng 2-3 giây).", tone: "spin" },
    REFUNDED: { title: "Đã trả vé", text: "Tiền đã được hoàn, vé đã được trả lại cho sự kiện.", tone: "info" },
  }
  const { title, text, tone } = content[order.status]
  return (
    <>
      {tone === "spin" && (
        <RefreshCw className="mx-auto animate-spin text-indigo-600" size={42} />
      )}
      {tone === "ok" && (
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
          <Check size={30} strokeWidth={3} />
        </span>
      )}
      {tone === "bad" && (
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-rose-100 text-rose-600">
          <CircleAlert size={28} />
        </span>
      )}
      {tone === "info" && (
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <Undo2 size={26} />
        </span>
      )}
      <h3 className="mt-5 text-xl font-bold">{title}</h3>
      <p className="mt-2 text-sm text-slate-500">{text}</p>
    </>
  )
}

function Modal({
  title,
  kicker,
  onClose,
  children,
}: {
  title: string
  kicker: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl shadow-slate-950/20"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.14em] text-indigo-600">
              {kicker}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">{title}</h2>
          </div>
          <button
            aria-label="Đóng"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function AuthModal({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError("")
    const data = new FormData(e.currentTarget)
    const email = String(data.get("email"))
    const password = String(data.get("password"))
    try {
      if (mode === "login") await api.login(email, password)
      else
        await api.register({
          email,
          password,
          fullName: String(data.get("fullName")),
          phone: String(data.get("phone")),
        })
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không kết nối được máy chủ.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      kicker="Tài khoản"
      title={mode === "login" ? "Đăng nhập" : "Đăng ký"}
      onClose={onClose}
    >
      <form onSubmit={submit} className="grid gap-4 p-6">
        {mode === "register" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field-label">
              Họ tên
              <input name="fullName" required maxLength={100} placeholder="Nguyễn Văn An" className="field-input" />
            </label>
            <label className="field-label">
              Số điện thoại
              <input name="phone" type="tel" required pattern="[0-9+ ]{8,20}" placeholder="09xx xxx xxx" className="field-input" />
            </label>
          </div>
        )}
        <label className="field-label">
          Email
          <input name="email" type="email" required placeholder="an@email.com" className="field-input" />
        </label>
        <label className="field-label">
          Mật khẩu
          <input
            name="password"
            type="password"
            required
            minLength={mode === "register" ? 6 : undefined}
            className="field-input"
          />
        </label>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <Button type="submit" disabled={submitting}>
          {submitting ? <RefreshCw className="animate-spin" size={16} /> : <LogIn size={16} />}
          {mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
        </Button>
        <p className="text-center text-sm text-slate-500">
          {mode === "login" ? "Chưa có tài khoản? " : "Đã có tài khoản? "}
          <button
            type="button"
            className="font-semibold text-indigo-600 hover:underline"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login")
              setError("")
            }}
          >
            {mode === "login" ? "Đăng ký" : "Đăng nhập"}
          </button>
        </p>
        {mode === "login" && (
          <p className="text-center text-xs text-slate-400">
            Tài khoản demo: {DEMO_ACCOUNT.email} / {DEMO_ACCOUNT.password}
          </p>
        )}
      </form>
    </Modal>
  )
}

function PurchaseModal({
  event,
  session,
  onLogin,
  onClose,
}: {
  event: EventItem
  session: Session | null
  onLogin: () => void
  onClose: () => void
}) {
  const [quantity, setQuantity] = useState(1)
  const [remaining, setRemaining] = useState(event.remaining)
  const [order, setOrder] = useState<Order | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (order) return
    const refresh = () =>
      api
        .getEvent(event.id)
        .then((item) => setRemaining(item.remaining))
        .catch(() => {})
    const timer = window.setInterval(refresh, 2000)
    return () => window.clearInterval(timer)
  }, [event.id, order])

  useOrderPolling(order, setOrder, setError)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError("")
    try {
      const created = await api.createOrder({ eventId: event.id, quantity })
      setOrder({ ...created, status: "PENDING" })
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại."
          : "Không thể gửi đơn hàng. Vui lòng thử lại.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal kicker="Đặt vé" title={event.name} onClose={onClose}>
      {order ? (
        <div className="px-6 py-10 text-center">
          <OrderResult order={order} />
          <OrderInfo order={order} />
          <div className="mt-6">
            <OrderActions order={order} onChange={setOrder} onError={setError} />
          </div>
          {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}
          <Button variant="secondary" className="mt-4" onClick={onClose}>
            <ArrowLeft size={16} /> Quay lại sự kiện
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="p-6">
          <div
            className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 ${
              remaining < 10
                ? "border-amber-200 bg-amber-50"
                : "border-emerald-200 bg-emerald-50"
            }`}
          >
            <span className="text-sm font-medium text-slate-600">
              Tình trạng trực tiếp
            </span>
            <span
              className={`flex items-center gap-2 text-sm font-bold ${
                remaining < 10 ? "text-amber-700" : "text-emerald-700"
              }`}
            >
              <span className="size-2 animate-pulse rounded-full bg-current" />{" "}
              Còn {remaining} vé
            </span>
          </div>
          {session ? (
            <div className="grid gap-4">
              <div className="rounded-xl border border-slate-200 px-4 py-3 text-sm">
                <p className="text-xs font-bold text-slate-500">Người mua</p>
                <p className="mt-1 font-semibold text-slate-800">
                  {session.user.fullName}
                </p>
                <p className="text-slate-500">
                  {session.user.email} · {session.user.phone}
                </p>
              </div>
              <label className="field-label">
                Số lượng
                <select
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="field-input"
                >
                  {[1, 2, 3, 4].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-5 text-center">
              <p className="text-sm text-slate-600">Đăng nhập để đặt vé.</p>
              <Button type="button" className="mt-3" onClick={onLogin}>
                <LogIn size={16} /> Đăng nhập
              </Button>
            </div>
          )}
          {remaining < quantity && (
            <p className="mt-4 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-700">
              <CircleAlert size={16} /> Số vé còn lại không đủ
            </p>
          )}
          {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}
          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5">
            <div>
              <p className="text-xs text-slate-500">Tổng cộng</p>
              <p className="text-xl font-extrabold text-slate-900">
                {money.format(event.price * quantity)}
              </p>
            </div>
            <Button type="submit" disabled={submitting || !session}>
              {submitting ? (
                <RefreshCw className="animate-spin" size={16} />
              ) : (
                <Check size={16} />
              )}{" "}
              Xác nhận đặt vé
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function MyOrdersPage({ session, onLogin }: { session: Session | null; onLogin: () => void }) {
  const [orders, setOrders] = useState<Order[]>([])
  const [events, setEvents] = useState<EventItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const hasTransient = orders.some((o) => TRANSIENT_STATUSES.includes(o.status))

  const refresh = () =>
    api
      .listOrders()
      .then(setOrders)
      .catch(() => setError("Không tải được danh sách đơn."))
      .finally(() => setLoading(false))

  useEffect(() => {
    api.getEvents().then(setEvents).catch(() => {})
  }, [])
  useEffect(() => {
    if (!session) return
    refresh()
  }, [session?.user.id])
  // Polling khi còn đơn đang chờ payment/refund-service
  useEffect(() => {
    if (!session || !hasTransient) return
    const timer = window.setInterval(refresh, 1000)
    return () => window.clearInterval(timer)
  }, [session?.user.id, hasTransient])

  const eventName = (id?: number) => events.find((e) => e.id === id)?.name ?? `Sự kiện #${id}`
  const replace = (order: Order) =>
    setOrders((current) => current.map((o) => (o.orderId === order.orderId ? order : o)))

  return (
    <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
      <div className="mb-6">
        <h1 className="text-3xl font-black tracking-tight text-slate-950">Vé của tôi</h1>
        <p className="mt-2 text-sm text-slate-500">
          Thanh toán, hủy đơn hoặc trả vé. Thanh toán và hoàn tiền được xử lý qua SQS bởi
          payment-service và refund-service.
        </p>
      </div>
      {!session ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm text-slate-500">Đăng nhập để xem vé của bạn.</p>
          <Button className="mt-4" onClick={onLogin}>
            <LogIn size={16} /> Đăng nhập
          </Button>
        </div>
      ) : loading ? (
        <div className="flex h-40 items-center justify-center text-slate-400">
          <RefreshCw className="animate-spin" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {error && <p className="border-b border-slate-100 px-4 py-3 text-sm text-rose-600">{error}</p>}
          <div className="overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th>Sự kiện</th>
                  <th>SL</th>
                  <th>Số tiền</th>
                  <th>Trạng thái</th>
                  <th>Instance xử lý</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.orderId} className="border-t border-slate-100">
                    <td>
                      <p className="font-semibold text-slate-800">{eventName(order.eventId)}</p>
                      <p className="font-mono text-xs text-slate-400">{order.orderId}</p>
                    </td>
                    <td>{order.quantity}</td>
                    <td>{order.amount != null ? money.format(order.amount) : "—"}</td>
                    <td>
                      <StatusBadge status={order.status} />
                    </td>
                    <td className="font-mono text-xs text-slate-500">
                      <p>giữ vé: {order.instanceId}</p>
                      {order.paidBy && <p>thanh toán: {order.paidBy}</p>}
                      {order.refundedBy && <p>hoàn tiền: {order.refundedBy}</p>}
                    </td>
                    <td className="text-right">
                      <OrderActions order={order} onChange={replace} onError={setError} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!orders.length && (
              <p className="py-16 text-center text-sm text-slate-400">Bạn chưa có đơn nào.</p>
            )}
          </div>
        </div>
      )}
    </main>
  )
}

function EventsPage({ session, onLogin }: { session: Session | null; onLogin: () => void }) {
  const [events, setEvents] = useState<EventItem[]>([])
  const [selected, setSelected] = useState<EventItem | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const refresh = () =>
      api
        .getEvents()
        .then(setEvents)
        .finally(() => setLoading(false))
    refresh()
    const timer = window.setInterval(refresh, 3000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <main>
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-18">
          <div className="max-w-2xl">
            <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-indigo-600">
              <span className="h-px w-6 bg-indigo-500" /> Sự kiện nổi bật
            </p>
            <h1 className="text-4xl font-black tracking-[-.035em] text-slate-950 sm:text-5xl">
              Chọn trải nghiệm.
              <br />
              <span className="text-slate-400">Đặt vé trong vài giây.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-500">
              Nền tảng bán vé hiệu năng cao, được thiết kế để luôn sẵn sàng ngay
              cả trong những đợt mở bán đông nhất.
            </p>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">
              Sự kiện sắp tới
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {events.length} sự kiện đang mở bán
            </p>
          </div>
          <span className="hidden items-center gap-2 text-xs font-medium text-slate-400 sm:flex">
            <RefreshCw size={13} /> Cập nhật mỗi 3 giây
          </span>
        </div>
        {loading ? (
          <div className="flex h-64 items-center justify-center text-slate-400">
            <RefreshCw className="animate-spin" />
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                onBuy={() => setSelected(event)}
              />
            ))}
          </div>
        )}
      </section>
      {selected && (
        <PurchaseModal
          event={selected}
          session={session}
          onLogin={onLogin}
          onClose={() => setSelected(null)}
        />
      )}
    </main>
  )
}

function MetricCard({
  label,
  value,
  icon: Icon,
  tone = "indigo",
}: {
  label: string
  value: string | number
  icon: React.ElementType
  tone?: "indigo" | "emerald" | "rose" | "amber"
}) {
  const colors = {
    indigo: "bg-indigo-50 text-indigo-600",
    emerald: "bg-emerald-50 text-emerald-600",
    rose: "bg-rose-50 text-rose-600",
    amber: "bg-amber-50 text-amber-600",
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </p>
        <span className={`rounded-lg p-2 ${colors[tone]}`}>
          <Icon size={16} />
        </span>
      </div>
      <p className="mt-3 text-2xl font-extrabold tracking-tight">{value}</p>
    </div>
  )
}

function DemoPage() {
  const [events, setEvents] = useState<EventItem[]>([])
  const [count, setCount] = useState(20)
  const [continuous, setContinuous] = useState(false)
  const [logs, setLogs] = useState<RequestLog[]>([])
  const [running, setRunning] = useState(false)
  const [target, setTarget] = useState<"order" | "auth">("order")
  const [eventId, setEventId] = useState(0)
  const [orderCount, setOrderCount] = useState(20)
  const [buyerCount, setBuyerCount] = useState(20)
  const [blast, setBlast] = useState({
    sent: 0,
    accepted: 0,
    errors: 0,
    held: 0,
    soldOut: 0,
    winners: 0,
    buyers: 0,
  })
  const [blasting, setBlasting] = useState(false)
  const [blastOrders, setBlastOrders] = useState<{ orderId: string; token: string }[]>([])
  const [payOrders, setPayOrders] = useState<Order[]>([])
  const [paying, setPaying] = useState(false)
  const runRef = useRef(false)
  // Trang Demo bắn đơn bằng các tài khoản buyerNN, không đụng phiên đăng nhập của người dùng
  const buyerTokens = useRef(new Map<number, string>())

  const refreshEvents = () => api.getEvents().then((data) => {
      setEvents(data)
      setEventId((id) => id || data[0]?.id || 0)
    })
  useEffect(() => {
    refreshEvents()
    const timer = window.setInterval(refreshEvents, 2000)
    return () => window.clearInterval(timer)
  }, [])

  async function sendRequests() {
    if (runRef.current) return
    runRef.current = true
    setRunning(true)
    const results = await Promise.all(
      Array.from({ length: count }, async (_, index): Promise<RequestLog> => {
        const start = performance.now()
        try {
          const instance =
            target === "auth" ? await api.whoAmIAuth() : await api.whoAmI()
          return {
            ...instance,
            id: Date.now() + index,
            time: new Date().toLocaleTimeString("vi-VN"),
            status: "Thành công",
            latency: Math.round(performance.now() - start),
          }
        } catch {
          return {
            instanceId: "—",
            az: "—",
            id: Date.now() + index,
            time: new Date().toLocaleTimeString("vi-VN"),
            status: "Lỗi",
            latency: Math.round(performance.now() - start),
          }
        }
      }),
    )
    setLogs((current) => [...results, ...current])
    setRunning(false)
    runRef.current = false
  }

  useEffect(() => {
    if (!continuous) return
    sendRequests()
    const timer = window.setInterval(sendRequests, 2000)
    return () => window.clearInterval(timer)
  }, [continuous, count, target])

  /** Đăng nhập song song n tài khoản người mua (mỗi lần đăng nhập cũng là tải cho auth-service). */
  async function loginBuyers(n: number) {
    await Promise.all(
      Array.from({ length: n }, async (_, i) => {
        if (!buyerTokens.current.has(i + 1))
          buyerTokens.current.set(i + 1, await api.buyerToken(i + 1))
      }),
    )
    return Array.from({ length: n }, (_, i) => buyerTokens.current.get(i + 1)!)
  }

  /**
   * Bắn orderCount đơn cùng lúc, chia vòng tròn cho buyerCount tài khoản,
   * rồi chờ consumer giữ vé xong để đếm ai giành được vé.
   */
  async function blastOrdersNow() {
    setBlasting(true)
    setPayOrders([])
    setBlast({ sent: orderCount, accepted: 0, errors: 0, held: 0, soldOut: 0, winners: 0, buyers: buyerCount })
    try {
      let tokens: string[]
      try {
        tokens = await loginBuyers(buyerCount)
      } catch {
        setBlast((b) => ({ ...b, errors: orderCount }))
        return
      }
      const results = await Promise.allSettled(
        Array.from({ length: orderCount }, (_, i) => {
          const token = tokens[i % tokens.length]
          return api
            .createOrder({ eventId, quantity: 1 }, token)
            .then((created) => ({ orderId: created.orderId, token, buyer: i % tokens.length }))
        }),
      )
      const created = results.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []))
      setBlastOrders(created)
      setBlast((b) => ({ ...b, accepted: created.length, errors: orderCount - created.length }))

      // Chờ consumer queue orders xử lý hết (tối đa 30 giây)
      for (let attempt = 0; attempt < 30; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1000))
        const latest = await Promise.all(
          created.map((o) => api.getOrder(o.orderId, o.token).catch(() => null)),
        )
        const held = latest.filter((o) => o?.status === "CONFIRMED").length
        const soldOut = latest.filter((o) => o?.status === "FAILED").length
        const winners = new Set(
          latest.flatMap((o, i) => (o?.status === "CONFIRMED" ? [created[i].buyer] : [])),
        ).size
        setBlast((b) => ({ ...b, held, soldOut, winners }))
        if (!latest.some((o) => o?.status === "PENDING")) break
      }
      refreshEvents()
    } finally {
      setBlasting(false)
    }
  }

  const success = logs.filter((item) => item.status === "Thành công").length
  const errors = logs.length - success
  const avg = logs.length
    ? Math.round(
        logs.reduce((sum, item) => sum + item.latency, 0) / logs.length,
      )
    : 0
  const chartData = useMemo(
    () =>
      Object.values(
        logs.reduce<Record<string, { name: string; requests: number }>>(
          (acc, item) => {
            const name = `${item.instanceId} · ${item.az.replace("ap-southeast-", "")}`
            acc[name] = acc[name] ?? { name, requests: 0 }
            acc[name].requests++
            return acc
          },
          {},
        ),
      ),
    [logs],
  )
  const selectedEvent = events.find((item) => item.id === eventId)

  /**
   * Thanh toán mọi đơn vừa giữ được: gửi N yêu cầu vào queue payments cùng lúc,
   * rồi xem các instance payment-service chia nhau xử lý.
   */
  async function payAll() {
    setPaying(true)
    try {
      const current = await Promise.all(
        blastOrders.map((o) => api.getOrder(o.orderId, o.token)),
      )
      const confirmed = blastOrders.filter((_, i) => current[i].status === "CONFIRMED")
      await Promise.allSettled(confirmed.map((o) => api.payOrder(o.orderId, o.token)))
      // Polling tới khi không còn đơn PAYING (tối đa 2 phút)
      for (let i = 0; i < 120; i++) {
        const latest = await Promise.all(
          confirmed.map((o) => api.getOrder(o.orderId, o.token)),
        )
        setPayOrders(latest)
        if (!latest.some((o) => o.status === "PAYING")) break
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
    } finally {
      setPaying(false)
    }
  }

  const payStats = useMemo(() => {
    const byInstance: Record<string, number> = {}
    payOrders.forEach((o) => {
      if (o.paidBy) byInstance[o.paidBy] = (byInstance[o.paidBy] ?? 0) + 1
    })
    return {
      waiting: payOrders.filter((o) => o.status === "PAYING").length,
      paid: payOrders.filter((o) => o.status === "PAID").length,
      failed: payOrders.filter((o) => o.status === "CONFIRMED").length,
      byInstance: Object.entries(byInstance).map(([name, orders]) => ({ name, orders })),
    }
  }, [payOrders])

  return (
    <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
      <div className="mb-9">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-indigo-600">
          AWS Architecture Lab
        </p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950">
          Demo Load Balancing
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
          Quan sát cách Application Load Balancer phân phối request và xử lý
          tranh chấp vé giữa nhiều instance.
        </p>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-5 border-b border-slate-100 p-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
                A
              </span>
              <h2 className="text-lg font-bold">Phân phối request</h2>
            </div>
            <p className="mt-2 text-sm text-slate-500">
              Gửi đồng thời đến{" "}
              <code className="font-mono">
                {target === "auth" ? "/api/auth/whoami" : "/api/whoami"}
              </code>{" "}
              ({target === "auth" ? "auth-service" : "order service"})
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="field-label w-40">
              Service
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value as "order" | "auth")}
                className="field-input"
              >
                <option value="order">Order service</option>
                <option value="auth">Auth service</option>
              </select>
            </label>
            <label className="field-label w-28">
              Số request
              <input
                type="number"
                min="1"
                max="200"
                value={count}
                onChange={(e) =>
                  setCount(Math.min(200, Math.max(1, Number(e.target.value))))
                }
                className="field-input"
              />
            </label>
            <Button onClick={sendRequests} disabled={running}>
              <Send size={15} /> Gửi request
            </Button>
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600">
              <input
                type="checkbox"
                checked={continuous}
                onChange={(e) => setContinuous(e.target.checked)}
                className="accent-indigo-600"
              />{" "}
              Chạy liên tục
            </label>
            <Button variant="danger" onClick={() => setLogs([])}>
              <Trash2 size={15} /> Xoá
            </Button>
          </div>
        </div>
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Tổng request"
            value={logs.length}
            icon={Activity}
          />
          <MetricCard
            label="Thành công"
            value={success}
            icon={Check}
            tone="emerald"
          />
          <MetricCard
            label="Lỗi"
            value={errors}
            icon={CircleAlert}
            tone="rose"
          />
          <MetricCard
            label="Độ trễ TB"
            value={`${avg} ms`}
            icon={Clock3}
            tone="amber"
          />
        </div>
        <div className="grid gap-5 px-5 pb-5 lg:grid-cols-[.9fr_1.1fr]">
          <div className="rounded-xl border border-slate-200 p-4">
            <h3 className="mb-4 text-sm font-bold">Request theo instance</h3>
            <div className="h-64">
              {chartData.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ left: -25, right: 8 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#e2e8f0"
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: "#94a3b8" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip cursor={{ fill: "#f8fafc" }} />
                    <Bar
                      dataKey="requests"
                      fill="#4f46e5"
                      radius={[5, 5, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Chưa có dữ liệu
                </div>
              )}
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-bold">20 request gần nhất</h3>
            </div>
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                  <tr>
                    <th>Thời gian</th>
                    <th>Instance</th>
                    <th>AZ</th>
                    <th>Trạng thái</th>
                    <th className="text-right">ms</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.slice(0, 20).map((row) => (
                    <tr key={row.id} className="border-t border-slate-100">
                      <td>{row.time}</td>
                      <td className="font-mono font-semibold">
                        {row.instanceId}
                      </td>
                      <td>{row.az}</td>
                      <td>
                        <span
                          className={
                            row.status === "Thành công"
                              ? "text-emerald-600"
                              : "text-rose-600"
                          }
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="text-right font-mono">{row.latency}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!logs.length && (
                <p className="py-16 text-center text-sm text-slate-400">
                  Nhấn “Gửi request” để bắt đầu
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5">
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-amber-500 text-sm font-bold text-white">
              B
            </span>
            <h2 className="text-lg font-bold">Mô phỏng người mua khác</h2>
          </div>
          <p className="mt-2 text-sm text-slate-500">
            Nhiều tài khoản cùng tranh một số vé ít ỏi (chọn Flash Sale, 5 vé)
            để kiểm thử race condition khi giữ vé. Đơn chia đều cho các tài
            khoản buyer01..buyer{String(buyerCount).padStart(2, "0")}@tickethub.local
            (mật khẩu demo123).
          </p>
        </div>
        <div className="grid gap-6 p-5 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="grid gap-4 sm:grid-cols-[1fr_140px_140px]">
            <label className="field-label">
              Sự kiện
              <div className="relative">
                <select
                  value={eventId}
                  onChange={(e) => setEventId(Number(e.target.value))}
                  className="field-input appearance-none pr-9"
                >
                  {events.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={15}
                  className="pointer-events-none absolute right-3 top-3 text-slate-400"
                />
              </div>
            </label>
            <label className="field-label">
              Số đơn
              <input
                type="number"
                min="1"
                max="500"
                value={orderCount}
                onChange={(e) =>
                  setOrderCount(
                    Math.min(500, Math.max(1, Number(e.target.value))),
                  )
                }
                className="field-input"
              />
            </label>
            <label className="field-label">
              Số tài khoản
              <input
                type="number"
                min="1"
                max={DEMO_BUYER_COUNT}
                value={buyerCount}
                onChange={(e) =>
                  setBuyerCount(
                    Math.min(DEMO_BUYER_COUNT, Math.max(1, Number(e.target.value))),
                  )
                }
                className="field-input"
              />
            </label>
          </div>
          <Button
            className="min-w-44"
            onClick={blastOrdersNow}
            disabled={blasting || !eventId}
          >
            {blasting ? (
              <RefreshCw className="animate-spin" size={16} />
            ) : (
              <Zap size={16} />
            )}{" "}
            Bắn đơn đồng loạt
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <p className="text-xs text-slate-400">Đã gửi</p>
            <p className="mt-1 text-xl font-bold">{blast.sent}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Đã tiếp nhận / lỗi</p>
            <p className="mt-1 text-xl font-bold">
              {blast.accepted}{" "}
              <span className="text-sm font-semibold text-rose-600">/ {blast.errors}</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Giữ được vé</p>
            <p className="mt-1 text-xl font-bold text-emerald-600">{blast.held}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Hết vé (FAILED)</p>
            <p className="mt-1 text-xl font-bold text-rose-600">{blast.soldOut}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Tài khoản giành được vé</p>
            <p className="mt-1 text-xl font-bold text-indigo-600">
              {blast.winners}{" "}
              <span className="text-xs font-medium text-slate-400">/ {blast.buyers}</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Vé còn lại</p>
            <p
              className={`mt-1 text-xl font-bold ${
                (selectedEvent?.remaining ?? 0) < 10
                  ? "text-amber-600"
                  : "text-indigo-600"
              }`}
            >
              {selectedEvent?.remaining ?? "—"}{" "}
              <span className="text-xs font-medium text-slate-400">
                / {selectedEvent?.total ?? "—"}
              </span>
            </p>
          </div>
        </div>
      </section>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-5 border-b border-slate-100 p-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-600 text-sm font-bold text-white">
                C
              </span>
              <h2 className="text-lg font-bold">Thanh toán hàng loạt qua SQS</h2>
            </div>
            <p className="mt-2 max-w-2xl text-sm text-slate-500">
              Thanh toán mọi đơn giữ được ở mục B. Yêu cầu vào queue{" "}
              <code className="font-mono">payments</code>, các instance
              payment-service chia nhau xử lý (mỗi đơn 2-3 giây). Queue càng dài
              thì ASG của payment-service càng scale-out.
            </p>
          </div>
          <Button onClick={payAll} disabled={paying || blasting || !blast.held}>
            {paying ? <RefreshCw className="animate-spin" size={16} /> : <CreditCard size={16} />}{" "}
            Thanh toán {blast.held ? `${blast.held} đơn` : ""}
          </Button>
        </div>
        <div className="grid gap-5 p-5 lg:grid-cols-[.6fr_1.4fr]">
          <div className="grid grid-cols-3 gap-3 self-start rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div>
              <p className="text-xs text-slate-400">Đang chờ</p>
              <p className="mt-1 text-xl font-bold text-amber-600">{payStats.waiting}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Đã thanh toán</p>
              <p className="mt-1 text-xl font-bold text-emerald-600">{payStats.paid}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Thất bại</p>
              <p className="mt-1 text-xl font-bold text-rose-600">{payStats.failed}</p>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <h3 className="mb-4 text-sm font-bold">Đơn đã thanh toán theo instance payment-service</h3>
            <div className="h-48">
              {payStats.byInstance.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={payStats.byInstance} margin={{ left: -25, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: "#f8fafc" }} />
                    <Bar dataKey="orders" fill="#059669" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Chưa có dữ liệu
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}

export default function App() {
  const [page, setPage] = useState<Page>("events")
  const [instance, setInstance] = useState<Instance | null>(null)
  const [showAuth, setShowAuth] = useState(false)
  const session = useSession()
  const openLogin = () => setShowAuth(true)
  useEffect(() => {
    api
      .whoAmI()
      .then(setInstance)
      .catch(() => {})
  }, [])
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <button
            onClick={() => setPage("events")}
            className="flex items-center gap-2.5"
          >
            <span className="flex size-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200">
              <Ticket size={19} strokeWidth={2.5} />
            </span>
            <span className="text-lg font-black tracking-tight">
              Ticket<span className="text-indigo-600">Hub</span>
            </span>
          </button>
          <nav className="flex h-full items-center gap-1">
            <button
              onClick={() => setPage("events")}
              className={`nav-link ${
                page === "events" ? "nav-link-active" : ""
              }`}
            >
              Sự kiện
            </button>
            <button
              onClick={() => setPage("orders")}
              className={`nav-link ${page === "orders" ? "nav-link-active" : ""}`}
            >
              Vé của tôi
            </button>
            {SHOW_DEMO_PAGE && (
              <button
                onClick={() => setPage("demo")}
                className={`nav-link ${page === "demo" ? "nav-link-active" : ""}`}
              >
                <Server size={15} /> Demo Load Balancing
              </button>
            )}
            <span className="mx-2 h-6 w-px bg-slate-200" />
            {session ? (
              <span className="flex items-center gap-2 text-sm">
                <span className="hidden font-semibold text-slate-700 sm:inline">
                  {session.user.fullName}
                </span>
                <button
                  onClick={() => api.logout()}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Đăng xuất"
                  title="Đăng xuất"
                >
                  <LogOut size={17} />
                </button>
              </span>
            ) : (
              <Button variant="secondary" className="h-9" onClick={openLogin}>
                <LogIn size={15} /> Đăng nhập
              </Button>
            )}
          </nav>
        </div>
      </header>
      {page === "events" && <EventsPage session={session} onLogin={openLogin} />}
      {page === "orders" && <MyOrdersPage session={session} onLogin={openLogin} />}
      {SHOW_DEMO_PAGE && page === "demo" && <DemoPage />}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
      <footer className="mt-12 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-7 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© 2026 TicketHub · Demo phục vụ mục đích nghiên cứu</p>
          <p className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-emerald-500" /> Phục vụ
            bởi:{" "}
            <strong className="font-mono font-semibold text-slate-700">
              {instance?.instanceId ?? "đang kết nối"} ({instance?.az ?? "—"})
            </strong>
          </p>
        </div>
      </footer>
    </div>
  )
}
