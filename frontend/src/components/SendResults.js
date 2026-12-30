import React, { useState } from "react";
import { Button, ButtonGroup, Form } from "react-bootstrap";
import { toast } from "react-toastify";
import QuickPickList from "./QuickPickList";

import "react-toastify/dist/ReactToastify.css";
import "./SendResults.css";

// Same rule as EMAIL_PATTERN in backend/sendGuard.js
const EMAIL_PATTERN =
  /^[a-z0-9_%+'-]+(\.[a-z0-9_%+'-]+)*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

function SendResults({ formData, setFormData, setErrMsg, history }) {
  const [email, setEmail] = useState("");
  const [formErrors, setFormErrors] = useState(null);
  const [sending, setSending] = useState(false);

  const cancel = () => {
    history.replace("/");
  };

  const emailResults = async (event) => {
    // Keep the browser from reloading the page when Enter is pressed
    event.preventDefault();
    if (sending) return;

    if (!EMAIL_PATTERN.test(email)) {
      setFormErrors("Please enter valid email address.");
    } else {
      try {
        setFormErrors(null);
        setSending(true);
        // The server requires a fresh, single-use token for every email
        const token = await window.grecaptcha.execute(
          process.env.REACT_APP_RECAPTCHA_SITE_KEY,
          { action: "sendemail" }
        );
        const response = await fetch(`${process.env.REACT_APP_BASEURL}/send`, {
          method: "POST",
          body: JSON.stringify({
            email,
            quickPicks: formData.quickPicks,
            token,
          }),
          headers: {
            "Content-Type": "application/json",
          },
        });

        const message = await response.json();

        if (!response.ok) {
          throw new Error(message.message);
        }

        setErrMsg("");
        setFormData((prev) => ({ ...prev, quickPicks: null }));
        toast("Email sent");
        history.replace("/");
      } catch (error) {
        // Stay here so the address doesn't have to be typed again
        setFormErrors(
          "Email not sent: " + (error.message || "Something went wrong!")
        );
        setSending(false);
      }
    }
  };

  return (
    <React.Fragment>
      <QuickPickList formData={formData} />
      <Form onSubmit={emailResults}>
        <Form.Group controlId="email" className="mb-4">
          <Form.Label>Enter Email</Form.Label>
          <Form.Control
            type="email"
            placeholder="Enter your email"
            value={email}
            required
            onChange={(e) => setEmail(e.target.value)}
          />
          {formErrors && <div className="text-danger">{formErrors}</div>}
        </Form.Group>
        <ButtonGroup className="float-lg-end">
          <Button type="submit" variant="primary" disabled={sending}>
            {sending ? "Sending..." : "Send Results"}
          </Button>
          <Button variant="secondary" onClick={cancel}>
            Cancel
          </Button>
        </ButtonGroup>
      </Form>
    </React.Fragment>
  );
}

export default SendResults;
