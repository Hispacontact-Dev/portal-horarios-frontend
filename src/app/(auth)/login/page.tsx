import { LoginView } from "@/components/auth/LoginView";
import { NEXT_QUERY_PARAM } from "@/lib/session/constants";
import { initialLoginModule } from "@/lib/utils/login-module";

interface LoginPageProps {
  searchParams: Record<string, string | string[] | undefined>;
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  const next = searchParams[NEXT_QUERY_PARAM];

  return <LoginView initialModule={initialLoginModule(typeof next === "string" ? next : null)} />;
}
