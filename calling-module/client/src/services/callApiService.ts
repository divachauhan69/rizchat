import axios, { type AxiosInstance } from "axios";
import type {
  CallAuthAdapter,
  CallParticipantProfile,
  CallRecord,
  CallStatus,
  CallType,
  IceConfigResponse,
  PaginatedCallHistoryResponse,
} from "@rizchat-calling/shared";

type UserDirectoryEntry = {
  id: string;
  displayName?: string;
  username?: string;
  avatarUrl?: string | null;
  avatar?: string | null;
  online?: boolean;
};

export class CallApiService {
  private readonly client: AxiosInstance;

  constructor(private readonly adapter: CallAuthAdapter) {
    this.client = axios.create({
      baseURL: adapter.apiBaseUrl,
      withCredentials: adapter.withCredentials ?? true,
    });

    this.client.interceptors.request.use(async (cfg) => {
      if (this.adapter.token) {
        cfg.headers.Authorization = `Bearer ${this.adapter.token}`;
      }
      if (this.adapter.getAuthHeaders) {
        const extra = await this.adapter.getAuthHeaders();
        Object.entries(extra).forEach(([k, v]) => {
          cfg.headers[k] = v;
        });
      }
      return cfg;
    });
  }

  async getIceConfig(): Promise<IceConfigResponse> {
    const res = await this.client.get<IceConfigResponse>("/calls/ice-config");
    return res.data;
  }

  async getActiveCall(): Promise<CallRecord | null> {
    const res = await this.client.get<{ call: CallRecord | null }>("/calls/active");
    return res.data.call;
  }

  async getCallHistory(params?: {
    page?: number;
    limit?: number;
    callType?: CallType;
    status?: CallStatus;
  }): Promise<PaginatedCallHistoryResponse> {
    const res = await this.client.get<PaginatedCallHistoryResponse>("/calls/history", { params });
    return res.data;
  }

  async getCallDetail(callId: string): Promise<CallRecord> {
    const res = await this.client.get<{ call: CallRecord }>(`/calls/${callId}`);
    return res.data.call;
  }

  async listDemoUsers(query = ""): Promise<CallParticipantProfile[]> {
    const res = await this.client.get<{ users: UserDirectoryEntry[] }>("/users", {
      params: query ? { query } : undefined,
    });
    return res.data.users.map((user) => ({
      id: user.id,
      displayName: user.displayName ?? user.username ?? user.id,
      avatarUrl: user.avatarUrl ?? user.avatar ?? null,
      ...(typeof user.online === "boolean" ? { online: user.online } : {}),
    }));
  }
}

export const standaloneAuthApi = {
  baseUrl: import.meta.env.VITE_CALL_API_URL ?? "http://localhost:4100/api",
  async me() {
    const res = await axios.get<{ user: CallParticipantProfile }>(`${this.baseUrl}/auth/me`, {
      withCredentials: true,
    });
    return res.data.user;
  },
  async login(payload: { email: string; password: string }) {
    const res = await axios.post<{ user: CallParticipantProfile; token: string }>(
      `${this.baseUrl}/auth/login`,
      payload,
      { withCredentials: true }
    );
    return res.data;
  },
  async register(payload: {
    username: string;
    email: string;
    displayName: string;
    password: string;
  }) {
    const res = await axios.post<{ user: CallParticipantProfile; token: string }>(
      `${this.baseUrl}/auth/register`,
      payload,
      { withCredentials: true }
    );
    return res.data;
  },
  async logout() {
    await axios.post(`${this.baseUrl}/auth/logout`, {}, { withCredentials: true });
  },
};
