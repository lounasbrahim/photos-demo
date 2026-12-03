import { Component } from "react";
import { Button } from "@hubside/ui";

import styles from "./ErrorBoundary.module.css";

class ErrorBoundary extends Component<
  { children?: React.ReactNode },
  { error: unknown }
> {
  state = { error: undefined };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className={styles.errorBoundary}>
          <p>Something went wrong.</p>
          <Button
            onClick={() => {
              window.location.reload();
            }}
          >
            Reload page
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}

export { ErrorBoundary };
