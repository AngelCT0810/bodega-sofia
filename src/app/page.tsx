import Dashboard from "@/app/dashboard";
import LoginForm from "@/app/login-form";
import { isAdminAuthenticated, isAdminAuthConfigured } from "@/lib/auth";
import { getDashboardSnapshot } from "@/lib/operations";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!(await isAdminAuthenticated())) {
    return <LoginForm configured={isAdminAuthConfigured()} />;
  }

  const initialData = await getDashboardSnapshot();
  return <Dashboard initialData={initialData} />;
}
