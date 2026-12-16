import { Component } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";

/**
 * Prevents blank white screens if a lazy-loaded route chunk or component throws.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected error occurred.",
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm space-y-4">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-rose-50 text-rose-600">
            <AlertTriangle size={24} />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Something went wrong loading this view
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {this.state.errorMessage}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 transition cursor-pointer"
          >
            <RotateCw size={14} />
            <span>Reload Workspace</span>
          </button>
        </div>
      </div>
    );
  }
}
