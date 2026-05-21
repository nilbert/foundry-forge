import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AgentsPage } from "./pages/AgentsPage";
import { AgentDetailPage } from "./pages/AgentDetailPage";
import { AgentTestPage } from "./pages/AgentTestPage";
import { AgentTestSuitePage } from "./pages/AgentTestSuitePage";
import { ExportPage } from "./pages/ExportPage";

const queryClient = new QueryClient();

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<AgentsPage />} />
          <Route path="/agents/:id" element={<AgentDetailPage />} />
          <Route path="/agents/:id/test" element={<AgentTestPage />} />
          <Route path="/agents/:id/test-suite" element={<AgentTestSuitePage />} />
          <Route path="/export" element={<ExportPage />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
