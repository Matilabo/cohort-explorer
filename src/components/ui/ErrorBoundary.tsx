import { Component, type ErrorInfo, type ReactNode } from "react";
import { EstadoError } from "./Estados";

interface Props {
  children: ReactNode;
  titulo?: string;
}
interface State {
  error: Error | null;
}

/** Último recurso: un error de render no debe dejar la pantalla en blanco. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Reportar a un servicio de errores en producción; aquí solo lo conservamos en el estado.
    void error;
    void info;
  }

  render() {
    if (this.state.error) {
      return (
        <EstadoError
          titulo={this.props.titulo ?? "Algo falló al mostrar esta sección"}
          error={this.state.error}
          onReintentar={() => this.setState({ error: null })}
        />
      );
    }
    return this.props.children;
  }
}
