import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StyledEngineProvider } from "@mui/material/styles";
import { LazyMotion, MotionConfig, domMax } from "motion/react";
import { App } from "./App";
import { ToastProvider } from "./components/ToastProvider";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
    },
  },
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <StyledEngineProvider injectFirst>
      <MotionConfig reducedMotion="user">
        <LazyMotion features={domMax} strict>
          <QueryClientProvider client={queryClient}>
            <ToastProvider>
              <App />
            </ToastProvider>
          </QueryClientProvider>
        </LazyMotion>
      </MotionConfig>
    </StyledEngineProvider>
  </React.StrictMode>
);
