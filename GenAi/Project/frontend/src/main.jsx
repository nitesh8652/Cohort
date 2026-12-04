import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import App from "./app/App.jsx";
import { ThemeProvider } from "./app/theme.jsx";
import { setupHttpClient } from "./app/setupHttpClient.js";
import { store } from "./app/store.js";
import "./index.css";

setupHttpClient(store);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Provider store={store}>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </Provider>
  </StrictMode>,
);
