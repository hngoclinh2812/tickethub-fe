export type EventItem = {
  id: number
  name: string
  date: string
  venue: string
  price: number
  total: number
  remaining: number
}

export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "FAILED"
  | "PAYING"
  | "PAID"
  | "CANCELLED"
  | "REFUNDING"
  | "REFUNDED"

/** Trạng thái đang chờ một service khác xử lý: FE cần polling. */
export const TRANSIENT_STATUSES: OrderStatus[] = ["PENDING", "PAYING", "REFUNDING"]

export type Order = {
  orderId: string
  status: OrderStatus
  eventId?: number
  quantity?: number
  amount?: number
  createdAt?: string
  /** Instance order service đã giữ vé (hoặc nhận đơn nếu còn PENDING) */
  instanceId: string
  az: string
  /** Instance payment-service / refund-service đã xử lý */
  paidBy?: string | null
  paidAz?: string | null
  refundedBy?: string | null
  refundedAz?: string | null
}

export type Instance = { instanceId: string; az: string; timestamp?: string }

export type User = { id: number; email: string; fullName: string; phone: string }

export type Session = { accessToken: string; expiresAt: number; user: User }

type TokenResponse = {
  accessToken: string
  tokenType: string
  expiresIn: number
  user: User
}

/** Lỗi HTTP kèm status, để FE phân biệt 401 (cần đăng nhập lại), 409 (sai trạng thái)... */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

// ---- Phiên đăng nhập (JWT lưu trong localStorage) ----

const SESSION_KEY = "tickethub.session"
const sessionListeners = new Set<(s: Session | null) => void>()

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const session = JSON.parse(raw) as Session
    if (session.expiresAt <= Date.now()) {
      localStorage.removeItem(SESSION_KEY)
      return null
    }
    return session
  } catch {
    return null
  }
}

function setSession(session: Session | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  else localStorage.removeItem(SESSION_KEY)
  sessionListeners.forEach((listener) => listener(session))
}

export function onSessionChange(listener: (s: Session | null) => void) {
  sessionListeners.add(listener)
  return () => {
    sessionListeners.delete(listener)
  }
}

function toSession(res: TokenResponse): Session {
  return {
    accessToken: res.accessToken,
    // Hết hạn sớm hơn 30 giây để không gửi token sắp hết hạn
    expiresAt: Date.now() + (res.expiresIn - 30) * 1000,
    user: res.user,
  }
}

// ---- Mock ----

// Bật mock bằng VITE_USE_MOCK=true (file .env.local khi dev, build arg khi build Docker)
const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true"
const instances: Instance[] = [
  { instanceId: "i-0a1b", az: "ap-southeast-1a" },
  { instanceId: "i-0e4f", az: "ap-southeast-1b" },
]
const authInstances: Instance[] = [
  { instanceId: "i-0auth1", az: "ap-southeast-1a" },
  { instanceId: "i-0auth2", az: "ap-southeast-1b" },
]
const workerInstances: Instance[] = [
  { instanceId: "i-0pay1", az: "ap-southeast-1a" },
  { instanceId: "i-0pay2", az: "ap-southeast-1b" },
]

const events: EventItem[] = [
  {
    id: 1,
    name: "Flash Sale – Concert Demo",
    date: "2027-06-20T19:30:00+07:00",
    venue: "Nhà thi đấu Phú Thọ, TP.HCM",
    price: 350000,
    total: 50,
    remaining: 5,
  },
  {
    id: 2,
    name: "Vietnam Cloud Next 2027",
    date: "2027-07-04T08:30:00+07:00",
    venue: "Thiskyhall Sala, TP.HCM",
    price: 490000,
    total: 250,
    remaining: 184,
  },
  {
    id: 3,
    name: "Jazz by the River",
    date: "2027-07-12T19:00:00+07:00",
    venue: "Nhà hát Bến Thành, TP.HCM",
    price: 620000,
    total: 120,
    remaining: 72,
  },
  {
    id: 4,
    name: "Saigon Design Week",
    date: "2027-08-01T09:00:00+07:00",
    venue: "Gem Center, TP.HCM",
    price: 280000,
    total: 180,
    remaining: 103,
  },
  {
    id: 5,
    name: "Indie Night: Thành phố mơ",
    date: "2027-08-15T20:00:00+07:00",
    venue: "Youth Cultural House, TP.HCM",
    price: 420000,
    total: 90,
    remaining: 0,
  },
  {
    id: 6,
    name: "Serverless Day Vietnam",
    date: "2027-09-05T08:00:00+07:00",
    venue: "National Convention Center, Hà Nội",
    price: 550000,
    total: 300,
    remaining: 241,
  },
]

type StoredOrder = Order & {
  eventId: number
  quantity: number
  userId: number
  resolveAt: number
}
const orders = new Map<string, StoredOrder>()
const mockUsers: (User & { password: string })[] = [
  {
    id: 1,
    email: "demo@tickethub.local",
    password: "demo123",
    fullName: "Người dùng Demo",
    phone: "0900000000",
  },
  ...Array.from({ length: 50 }, (_, i) => ({
    id: i + 2,
    email: `buyer${String(i + 1).padStart(2, "0")}@tickethub.local`,
    password: "demo123",
    fullName: `Người mua ${String(i + 1).padStart(2, "0")}`,
    phone: `09000000${String(i + 1).padStart(2, "0")}`,
  })),
]
let orderCounter = 1000
let botStarted = false

function pick<T>(items: T[]) {
  return items[Math.floor(Math.random() * items.length)]
}

function delay() {
  return new Promise((resolve) =>
    setTimeout(resolve, 100 + Math.random() * 300),
  )
}

/** Mô phỏng các consumer SQS: chuyển trạng thái khi tới hạn. */
function advanceOrder(order: StoredOrder) {
  if (Date.now() < order.resolveAt) return
  const event = events.find((item) => item.id === order.eventId)
  if (order.status === "PENDING") {
    if (event && event.remaining >= order.quantity) {
      event.remaining -= order.quantity
      order.status = "CONFIRMED"
    } else {
      order.status = "FAILED"
    }
  } else if (order.status === "PAYING") {
    const worker = pick(workerInstances)
    order.status = "PAID"
    order.paidBy = worker.instanceId
    order.paidAz = worker.az
  } else if (order.status === "REFUNDING") {
    const worker = pick(workerInstances)
    order.status = "REFUNDED"
    order.refundedBy = worker.instanceId.replace("pay", "refund")
    order.refundedAz = worker.az
    if (event) event.remaining += order.quantity
  }
}

function startBot() {
  if (botStarted) return
  botStarted = true
  window.setInterval(() => {
    const event = events.find((item) => item.id === 1)
    if (event && event.remaining > 0) event.remaining -= 1
  }, 3000)
}

function mockUserId(headers?: HeadersInit): number {
  const auth = new Headers(headers).get("Authorization") ?? ""
  const id = Number(auth.replace("Bearer mock-", ""))
  if (!id) throw new ApiError(401, "Cần đăng nhập")
  return id
}

function view(order: StoredOrder): Order {
  const { userId: _u, resolveAt: _r, ...rest } = order
  return structuredClone(rest)
}

function mockToken(user: User): TokenResponse {
  return {
    accessToken: `mock-${user.id}`,
    tokenType: "Bearer",
    expiresIn: 3600,
    user: { id: user.id, email: user.email, fullName: user.fullName, phone: user.phone },
  }
}

async function mockRequest<T>(path: string, init?: RequestInit): Promise<T> {
  startBot()
  await delay()
  const body = init?.body ? JSON.parse(String(init.body)) : {}
  const method = init?.method ?? "GET"

  orders.forEach(advanceOrder)

  if (path === "/api/auth/login" && method === "POST") {
    const user = mockUsers.find(
      (u) => u.email === String(body.email).toLowerCase() && u.password === body.password,
    )
    if (!user) throw new ApiError(401, "Sai email hoặc mật khẩu")
    return mockToken(user) as T
  }
  if (path === "/api/auth/register" && method === "POST") {
    const email = String(body.email).toLowerCase()
    if (mockUsers.some((u) => u.email === email))
      throw new ApiError(409, "Email đã được đăng ký")
    const user = { ...body, email, id: mockUsers.length + 1 }
    mockUsers.push(user)
    return mockToken(user) as T
  }
  if (path === "/api/auth/whoami") return pick(authInstances) as T
  if (path === "/api/events") return structuredClone(events) as T
  if (path.startsWith("/api/events/")) {
    const event = events.find((item) => item.id === Number(path.split("/").pop()))
    if (!event) throw new ApiError(404, "Không tìm thấy sự kiện")
    return structuredClone(event) as T
  }
  if (path === "/api/whoami") return pick(instances) as T

  const userId = mockUserId(init?.headers)
  if (path === "/api/orders" && method === "POST") {
    const event = events.find((item) => item.id === body.eventId)
    if (!event) throw new ApiError(404, "Sự kiện không hợp lệ")
    const instance = pick(instances)
    const order: StoredOrder = {
      orderId: `ORD-${++orderCounter}`,
      status: "PENDING",
      eventId: body.eventId,
      quantity: body.quantity,
      amount: event.price * body.quantity,
      createdAt: new Date().toISOString(),
      userId,
      resolveAt: Date.now() + 2000,
      ...instance,
    }
    orders.set(order.orderId, order)
    return { orderId: order.orderId, ...instance } as T
  }
  if (path === "/api/orders" && method === "GET") {
    return [...orders.values()]
      .filter((o) => o.userId === userId)
      .reverse()
      .map(view) as T
  }
  const match = path.match(/^\/api\/orders\/([^/]+)(\/pay|\/cancel)?$/)
  const order = match ? orders.get(match[1]) : undefined
  if (!order || order.userId !== userId)
    throw new ApiError(404, "Không tìm thấy đơn hàng")
  if (match?.[2] === "/pay") {
    if (order.status !== "CONFIRMED")
      throw new ApiError(409, `Không thể thanh toán đơn ${order.status}`)
    order.status = "PAYING"
    order.resolveAt = Date.now() + 2000 + Math.random() * 1000
  } else if (match?.[2] === "/cancel") {
    if (order.status === "CONFIRMED") {
      order.status = "CANCELLED"
      const event = events.find((item) => item.id === order.eventId)
      if (event) event.remaining += order.quantity
    } else if (order.status === "PAID") {
      order.status = "REFUNDING"
      order.resolveAt = Date.now() + 2000 + Math.random() * 1000
    } else {
      throw new ApiError(409, `Không thể hủy đơn ${order.status}`)
    }
  }
  return view(order) as T
}

// ---- Gọi API thật ----

type RequestOptions = RequestInit & {
  /** Gắn JWT của phiên hiện tại (mặc định) hoặc một token cụ thể. */
  token?: string | null
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, ...init } = options
  const accessToken = token === undefined ? getSession()?.accessToken : token
  const headers = new Headers(init.headers)
  if (init.body) headers.set("Content-Type", "application/json")
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`)

  if (USE_MOCK) return mockRequest<T>(path, { ...init, headers })

  const response = await fetch(path, { ...init, headers })
  if (!response.ok) {
    // Lỗi trả về dạng ProblemDetail: { detail, status, title }
    const problem = await response.json().catch(() => null)
    if (response.status === 401 && token === undefined && getSession()) {
      setSession(null) // token hết hạn hoặc sai secret: buộc đăng nhập lại
    }
    throw new ApiError(
      response.status,
      problem?.detail ?? `HTTP ${response.status}`,
    )
  }
  return response.json() as Promise<T>
}

const post = (body?: unknown): RequestInit => ({
  method: "POST",
  body: body === undefined ? undefined : JSON.stringify(body),
})

export const DEMO_ACCOUNT = { email: "demo@tickethub.local", password: "demo123" }

/** 50 tài khoản người mua seed sẵn (auth-service V3), cùng mật khẩu với tài khoản demo. */
export const DEMO_BUYER_COUNT = 50
export const demoBuyerEmail = (index: number) =>
  `buyer${String(index).padStart(2, "0")}@tickethub.local`

export const api = {
  // auth-service (ALB: /api/auth/*)
  login: async (email: string, password: string) => {
    const res = await request<TokenResponse>("/api/auth/login", {
      ...post({ email, password }),
      token: null,
    })
    setSession(toSession(res))
    return res.user
  },
  register: async (body: {
    email: string
    password: string
    fullName: string
    phone: string
  }) => {
    const res = await request<TokenResponse>("/api/auth/register", {
      ...post(body),
      token: null,
    })
    setSession(toSession(res))
    return res.user
  },
  logout: () => setSession(null),
  /** Token của tài khoản người mua thứ index (1..50), không đổi phiên hiện tại. */
  buyerToken: async (index: number) =>
    (
      await request<TokenResponse>("/api/auth/login", {
        ...post({ email: demoBuyerEmail(index), password: DEMO_ACCOUNT.password }),
        token: null,
      })
    ).accessToken,
  whoAmIAuth: () => request<Instance>("/api/auth/whoami", { token: null }),

  // order service (ALB: /api/* còn lại)
  getEvents: () => request<EventItem[]>("/api/events", { token: null }),
  getEvent: (id: number) => request<EventItem>(`/api/events/${id}`, { token: null }),
  whoAmI: () => request<Instance>("/api/whoami", { token: null }),
  createOrder: (body: { eventId: number; quantity: number }, token?: string) =>
    request<{ orderId: string; instanceId: string; az: string }>("/api/orders", {
      ...post(body),
      token,
    }),
  getOrder: (id: string, token?: string) =>
    request<Order>(`/api/orders/${id}`, { token }),
  listOrders: () => request<Order[]>("/api/orders"),
  /** CONFIRMED → PAYING (202). Polling tới PAID. */
  payOrder: (id: string, token?: string) =>
    request<Order>(`/api/orders/${id}/pay`, { ...post(), token }),
  /** CONFIRMED → CANCELLED (200), PAID → REFUNDING (202, polling tới REFUNDED). */
  cancelOrder: (id: string) => request<Order>(`/api/orders/${id}/cancel`, post()),
}
