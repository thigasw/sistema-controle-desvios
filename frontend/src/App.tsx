import { BrowserRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import { RequireRole } from "./routes/RequireRole";
import { AppLayout } from "./components/layout/AppLayout";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DeviationsPage } from "./pages/DeviationsPage";
import { DriversPage } from "./pages/DriversPage";
import { DriverHistoryPage } from "./pages/DriverHistoryPage";
import { FarolHistoryPage } from "./pages/FarolHistoryPage";
import { ParametersPage } from "./pages/ParametersPage";
import { SettingsPage } from "./pages/SettingsPage";
import { UsersPage } from "./pages/UsersPage";
import { DangerZonePage } from "./pages/DangerZonePage";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/desvios" element={<DeviationsPage />} />
                  <Route path="/condutores" element={<DriversPage />} />
                  <Route path="/condutores/:driverId" element={<DriverHistoryPage />} />
                  <Route path="/historico-farol" element={<FarolHistoryPage />} />
                  <Route element={<RequireRole roles={["ADMIN", "GESTOR"]} />}>
                    <Route path="/parametros" element={<ParametersPage />} />
                    <Route path="/regras-sla" element={<SettingsPage />} />
                  </Route>
                  <Route element={<RequireRole roles={["ADMIN"]} />}>
                    <Route path="/usuarios" element={<UsersPage />} />
                    <Route path="/zona-risco" element={<DangerZonePage />} />
                  </Route>
                </Route>
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
