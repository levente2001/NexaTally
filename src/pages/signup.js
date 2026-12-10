import React from "react";
import { Link, Redirect } from "react-router-dom";

import { authStates, withAuth } from "../components/auth";
import en from "../utils/i18n";
import { createNewUser } from "../utils/firebase";
import { createCompany } from "../utils/company";
import Loader from "../components/loader";
import { validateEmailPassword } from "../utils/helpers";

import "../styles/login.css";

class SignUp extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      companyName: "",
      email: "",
      password: "",
      retype: "",
      error: "",
      creatingCompany: false,
    };
    this.handleInputChange = this.handleInputChange.bind(this);
    this.handleSubmit = this.handleSubmit.bind(this);
  }

  handleInputChange(event) {
    const target = event.target;
    const value = target.value;
    const name = target.name;

    this.setState({
      [name]: value,
      error: "",
    });

    //Verify that password fields match
    if (target.type === "password") {
      this.setState(function(state) {
        if (state.password !== state.retype) {
          return {
            error: en.ERRORS.PASSWORD_MISMATCH,
          };
        }
      });
    }
  }

  handleSubmit(event) {
    event.preventDefault();

    if (this.state.error) {
      return;
    }

    //Validate email & password
    const errorMsg = validateEmailPassword(
      this.state.email,
      this.state.password
    );

    if (errorMsg) {
      this.setState({
        error: errorMsg,
      });
      return;
    }

    this.setState({ creatingCompany: Boolean(this.state.companyName.trim()) });
    createNewUser(this.state.email, this.state.password)
      .then(async user => {
        // Optional: invited employees leave this empty and accept their
        // invite after signup instead of creating a separate company.
        if (this.state.companyName.trim()) {
          await createCompany(user, this.state.companyName);
          this.setState({ creatingCompany: false });
        }
      })
      .catch(e => {
        this.setState({ creatingCompany: false });
        console.log("Error signing up", e);
        if (e.code === "auth/email-already-in-use") {
          this.setState({
            error: "Email already in use",
          });
        } else if (e.message) {
          this.setState({ error: e.message });
        }
      });
  }

  render() {
    if (this.props.authState === authStates.INITIAL_VALUE) {
      return <Loader />;
    }

    if (this.props.authState === authStates.LOGGED_IN && !this.state.creatingCompany) {
      return <Redirect to="/"></Redirect>;
    }

    const errorMsg = this.state.error;

    return (
      <form onSubmit={this.handleSubmit}>
        <div className="containerr">
          <h2>{en.GREETINGS.SIGNUP}</h2>

          <input
            type="text"
            placeholder="Vállalkozás neve (meghívó esetén hagyd üresen)"
            name="companyName"
            onChange={this.handleInputChange}
          />

          <input
            type="text"
            placeholder={en.FORM_FIELDS.EMAIL}
            name="email"
            onChange={this.handleInputChange}
            required
          />

          <input
            type="password"
            placeholder={en.FORM_FIELDS.PASSWORD}
            name="password"
            onChange={this.handleInputChange}
            required
          />

          <input
            type="password"
            placeholder={en.FORM_FIELDS.RETYPE_PASSWORD}
            name="retype"
            onChange={this.handleInputChange}
            required
          />

          {errorMsg && <p className="error">Error: {errorMsg}</p>}
          <button type="submit">Signup</button>

          <p>Már van fiókod?</p>
          <Link to="/login">Bejelentkezés</Link>
        </div>
      </form>
    );
  }
}

export default withAuth(SignUp);
