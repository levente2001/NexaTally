import React from "react";
import { Redirect } from "react-router-dom";
import { authStates } from "./auth";
import Loader from "./loader";
import { resolveUserCompany } from "../utils/company";

/**
 * Resolves the signed-in user's company before rendering a business page.
 * Expects authState/user props from withAuth. Users without a company are
 * sent to onboarding, where they can create one or accept an invite.
 */
export function withCompany(WrappedComponent) {
  return class extends React.Component {
    constructor(props) {
      super(props);
      this.state = { resolving: true, resolved: null, error: "" };
      this.mounted = false;
      this.resolvingForUid = null;
    }

    componentDidMount() {
      this.mounted = true;
      this.resolveIfNeeded();
    }

    componentDidUpdate() {
      this.resolveIfNeeded();
    }

    componentWillUnmount() {
      this.mounted = false;
    }

    resolveIfNeeded() {
      const { authState, user } = this.props;
      if (authState !== authStates.LOGGED_IN || !user) return;
      if (this.resolvingForUid === user.uid) return;
      this.resolvingForUid = user.uid;
      this.setState({ resolving: true, error: "" });
      resolveUserCompany(user)
        .then(resolved => {
          if (this.mounted) this.setState({ resolving: false, resolved });
        })
        .catch(error => {
          if (this.mounted) {
            this.setState({
              resolving: false,
              resolved: null,
              error: error.message || "Nem sikerült betölteni a cégadatokat.",
            });
          }
        });
    }

    render() {
      const { authState } = this.props;
      if (authState === authStates.INITIAL_VALUE) return <Loader />;
      if (authState === authStates.LOGGED_OUT) return <Redirect to="/login" />;
      if (this.state.resolving) return <Loader />;
      if (this.state.error) {
        return (
          <div style={{ padding: 24, fontFamily: "sans-serif" }}>
            <h1>NexaTally</h1>
            <p>{this.state.error}</p>
            <button type="button" onClick={() => window.location.reload()}>
              Újrapróbálom
            </button>
          </div>
        );
      }
      if (!this.state.resolved) return <Redirect to="/company-setup" />;
      const { companyId, company, role, member, companies } = this.state.resolved;
      return (
        <WrappedComponent
          {...this.props}
          companyId={companyId}
          company={company}
          companyRole={role}
          companyMember={member}
          companies={companies}
        />
      );
    }
  };
}
