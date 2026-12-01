import { render } from "preact";
import "@fontsource-variable/roboto-flex";
import "material-symbols/outlined.css";
import "./styles.css";
import { App } from "./App";
import { guardHistoryNavigation, installDiag } from "./core/diag";

installDiag();
guardHistoryNavigation();

render(<App />, document.getElementById("app")!);
