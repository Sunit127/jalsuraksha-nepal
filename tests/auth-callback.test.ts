import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  next: undefined as string | undefined,
  role: "citizen",
  exchange: vi.fn(),
  cookieSet: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "js-auth-next" && state.next ? { value: state.next } : undefined),
    set: state.cookieSet,
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/lib/supabase/env", () => ({
  SUPABASE_URL: "https://project.example",
  SUPABASE_PUBLISHABLE_KEY: "key",
  isSupabaseConfigured: () => true,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { exchangeCodeForSession: state.exchange },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: state.role } }) }) }) }),
  }),
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: null }) } }),
}));

import { GET } from "@/app/auth/callback/route";
import { proxy } from "@/proxy";

const SITE = "https://site.example";
const APP_UA = "Mozilla/5.0 (Linux; Android 16) JalSurakshaApp/1 fcm/1";
const request = (path: string, app = false) =>
  new NextRequest(`${SITE}${path}`, { headers: { "user-agent": app ? APP_UA : "Mozilla/5.0" } });
const callback = (path: string, app = false) => GET(request(path, app)).then(String, (e: Error) => e.message);

beforeEach(() => {
  state.next = undefined;
  state.role = "citizen";
  state.cookieSet.mockClear();
  state.exchange.mockReset().mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
});

describe("Google sign-in callback", () => {
  it("opens each role's portal, with no dashboard in the apps", async () => {
    expect(await callback("/auth/callback?code=good-code")).toBe("REDIRECT /citizen");
    state.role = "rescue";
    expect(await callback("/auth/callback?code=good-code", true)).toBe("REDIRECT /rescue");
    state.role = "admin";
    expect(await callback("/auth/callback?code=good-code", true)).toBe("REDIRECT /rescue");
    expect(await callback("/auth/callback?code=good-code")).toBe("REDIRECT /dashboard");
  });

  it("returns to the page the person came from, on this site only, once", async () => {
    state.next = "/citizen/profile";
    expect(await callback("/auth/callback?code=good-code")).toBe("REDIRECT /citizen/profile");
    expect(state.cookieSet).toHaveBeenCalledWith("js-auth-next", "", expect.objectContaining({ maxAge: 0 }));
    state.next = "//evil.example";
    expect(await callback("/auth/callback?code=good-code")).toBe("REDIRECT /citizen");
  });

  it("goes back to login when the code is missing, malformed or refused", async () => {
    expect(await callback("/auth/callback")).toBe("REDIRECT /auth/login?error=google");
    expect(await callback("/auth/callback?code=%3Cscript%3E")).toBe("REDIRECT /auth/login?error=google");
    expect(state.exchange).not.toHaveBeenCalled();
    state.exchange.mockResolvedValue({ data: { user: null }, error: { message: "bad verifier" } });
    expect(await callback("/auth/callback?code=stolen-code")).toBe("REDIRECT /auth/login?error=google");
  });
});

describe("proxy", () => {
  const location = async (path: string, app = false) => (await proxy(request(path, app))).headers.get("location");

  it("sends the apps from the dashboard to the rescue portal", async () => {
    expect(await location("/dashboard/users?x=1", true)).toBe(`${SITE}/rescue`);
    expect(await location("/citizen/sos", true)).toBeNull();
  });

  it("still asks signed-out visitors to sign in", async () => {
    expect(await location("/dashboard")).toContain("/auth/login?next=%2Fdashboard");
    expect(await location("/rescue", true)).toContain("/auth/login?next=%2Frescue");
  });
});
