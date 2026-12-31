import React, { useState, useRef } from "react";
import { Row, Col, Form, ButtonGroup, Button } from "react-bootstrap";
import CustomGameFields from "./CustomGameFields";

const audio = new Audio(`${process.env.PUBLIC_URL}/media/success.mp3`);

const LotteryQPForm = ({
  supportedGames,
  formData,
  setFormData,
  onFormSubmitter,
  onCustomSubmitter,
  onFormReset,
}) => {
  const [errMsg, setErrMsg] = useState();
  const [waiting, setWaiting] = useState(false);
  const mustIncludeNumbers = useRef();
  const pBall = useRef();

  const gameInfo = supportedGames.find((e) => e.shortname === formData.game);

  const isCustom = formData.category === "custom";
  const canSubmit = isCustom
    ? formData.description.trim() !== "" && !waiting
    : formData.game !== "";

  const categories = [...new Set(supportedGames.map((e) => e.category))];
  const visibleGames = supportedGames.filter(
    (e) => !formData.category || e.category === formData.category
  );

  const textChangeHandler = (event) => {
    event.target.setCustomValidity("");
    setFormData({ ...formData, [event.target.name]: event.target.value });
  };

  // Otherwise the browser keeps blocking the form over a value that's now gone
  const clearFieldErrors = () => {
    // These fields aren't on the page for a custom game
    mustIncludeNumbers.current?.setCustomValidity("");
    pBall.current?.setCustomValidity("");
  };

  const categoryChangeHandler = (event) => {
    const category = event.target.value;
    const gameStaysVisible =
      !gameInfo || !category || gameInfo.category === category;
    if (gameStaysVisible && !isCustom && category !== "custom") {
      setFormData({ ...formData, category });
      return;
    }
    // The game being shown is about to be hidden, so clear it
    clearFieldErrors();
    setErrMsg("");
    setFormData({
      ...formData,
      category,
      game: "",
      quickPicks: null,
      question: "",
      mustIncludeNumbers: "",
      desiredPowerBall: "",
    });
  };

  const gameClickHandler = (event) => {
    event.persist();
    clearFieldErrors();
    setFormData((prev) => {
      if (prev.game !== event.target.value) {
        return {
          ...formData,
          game: event.target.value,
          quickPicks: null,
          mustIncludeNumbers: "",
          desiredPowerBall: "",
        };
      }
      return { ...formData, game: event.target.value };
    });
  };

  const effectsClickHandler = (event) => {
    setFormData({ ...formData, allowMedia: event.target.checked });
  };

  const submitClicker = async (event) => {
    if (formData.allowMedia) {
      await audio.play();
    }
  };

  const includeNumbersState = (mustIncludeNumbers) => {
    const requested = mustIncludeNumbers
      .split(/[\s,]+/)
      .filter((e) => e !== "")
      .map((e) => Number(e));
    if (
      !requested.every(
        (e) => e >= gameInfo.minnumber && e <= gameInfo.maxnumber
      )
    ) {
      return "Numbers to Include in Result have Values Found That Are Out of Range for this Game";
    }
    // Repeats count once, as they do on the server
    if (new Set(requested).size > gameInfo.count) {
      return "Too many Must Include Values Encountered";
    }
    return "";
  };

  const desiredPowerBallState = (desiredPowerBall) => {
    const intDesiredPowerBall = Number(desiredPowerBall);
    if (gameInfo.pball) {
      if (intDesiredPowerBall !== 0) {
        if (
          intDesiredPowerBall < gameInfo.pball.minnumber ||
          intDesiredPowerBall > gameInfo.pball.maxnumber
        ) {
          return "Desired Extra Ball Out of Range for this Game";
        }
      }
    } else {
      if (intDesiredPowerBall !== 0) {
        return "No Desired Extra Ball Allowed for this Game";
      }
    }
    return "";
  };

  const submitQPHandler = async (event) => {
    event.preventDefault();
    if (isCustom) {
      setWaiting(true);
      await onCustomSubmitter(formData);
      setWaiting(false);
      return;
    }
    let errMsg = "";
    const strIncludeNumberState = includeNumbersState(
      formData.mustIncludeNumbers
    );
    if (strIncludeNumberState) {
      errMsg += strIncludeNumberState;
    }
    const strDesiredPowerBallState = desiredPowerBallState(
      formData.desiredPowerBall
    );
    if (strDesiredPowerBallState) {
      if (errMsg) {
        errMsg += "<br>";
      }
      errMsg += strDesiredPowerBallState;
    }
    if (errMsg) {
      setErrMsg(errMsg);
      setFormData({ ...formData, quickPicks: null });
    } else {
      setErrMsg("");
      onFormSubmitter(formData);
    }
  };

  const resetForm = (event) => {
    // React resets the fields, not the browser
    event.preventDefault();
    clearFieldErrors();
    setErrMsg("");
    onFormReset();
  };

  return (
    <React.Fragment>
      <section id="quickpickform">
        <Row>
          <Col>
            {errMsg && (
              <p
                className="alert alert-danger"
                dangerouslySetInnerHTML={{ __html: errMsg }}
              ></p>
            )}
            <Form onSubmit={submitQPHandler} onReset={resetForm}>
              <Form.Group controlId="category" className="mb-4">
                <Form.Label>Show games for</Form.Label>
                <Form.Select
                  value={formData.category}
                  onChange={categoryChangeHandler}
                >
                  <option value="">All games</option>
                  {categories.map((e) => (
                    <option key={e} value={e}>
                      {e}
                    </option>
                  ))}
                  <option value="custom">Custom generator</option>
                </Form.Select>
              </Form.Group>
              {isCustom ? (
                <CustomGameFields
                  description={formData.description}
                  question={formData.question}
                  onChange={textChangeHandler}
                />
              ) : (
                <>
                  <Form.Group controlId="NoOfQuickPicks" className="mb-4">
                    <Form.Label>No of QuickPicks</Form.Label>
                    <Form.Control
                      type="number"
                      name="number"
                      min="1"
                      max="25"
                      step="1"
                      placeholder="Enter a number between 1 and 25"
                      value={formData.number}
                      required
                      onChange={textChangeHandler}
                    />
                  </Form.Group>
                  <Form.Group as={Row} className="mb-4">
                    {visibleGames.map((e) => (
                      <Col md={6} xl={4} key={e.shortname + "col"} className="mb-2">
                        <Form.Check
                          type="radio"
                          name="LotteryGame"
                          label={[
                            <strong key={e.shortname + "strong"}>
                              {e.longname}
                            </strong>,
                            ": ",
                            e.description,
                          ]}
                          value={e.shortname}
                          id={e.shortname}
                          key={e.shortname + "check"}
                          data-padding={e.padding}
                          checked={formData.game === e.shortname}
                          onChange={gameClickHandler}
                        />
                      </Col>
                    ))}
                  </Form.Group>
                  <Form.Group controlId="mustIncludeNumbers" className="mb-4">
                    <Form.Label>Numbers to Include in Result</Form.Label>
                    <Form.Control
                      ref={mustIncludeNumbers}
                      type="text"
                      name="mustIncludeNumbers"
                      placeholder={
                        !formData.game || gameInfo.type !== 0
                          ? "Option not allowed for this game"
                          : "Enter numbers separated by spaces or comma"
                      }
                      value={formData.mustIncludeNumbers}
                      pattern="\s*\d+((\s*,?\s*)\d+)*\s*"
                      onInvalid={(e) =>
                        e.target.setCustomValidity(
                          "Separate numbers with spaces or comma"
                        )
                      }
                      onChange={textChangeHandler}
                      disabled={!formData.game || gameInfo.type !== 0}
                    />
                  </Form.Group>
                  <Form.Group controlId="desiredPowerBall" className="mb-4">
                    <Form.Label>Force extra ball to this value</Form.Label>
                    <Form.Control
                      ref={pBall}
                      type="number"
                      name="desiredPowerBall"
                      min="1"
                      step="1"
                      placeholder={
                        !formData.game || !gameInfo.pball
                          ? "Option not allowed for this game"
                          : "Enter an optional number"
                      }
                      value={formData.desiredPowerBall}
                      onInvalid={(e) =>
                        e.target.setCustomValidity(
                          "Extra ball must be a whole number, 1 or higher"
                        )
                      }
                      onChange={textChangeHandler}
                      disabled={!formData.game || !gameInfo.pball}
                    />
                  </Form.Group>
                </>
              )}
              <Form.Group className="mb-4">
                <Form.Check
                  type="switch"
                  id="allowEffects"
                  label="Allow Media Effects?"
                  checked={formData.allowMedia}
                  onChange={effectsClickHandler}
                />
              </Form.Group>
              <ButtonGroup className="mb-5">
                <Button
                  type="submit"
                  variant="primary"
                  onClick={submitClicker}
                  disabled={!canSubmit}
                >
                  {isCustom && waiting ? "Working on it..." : "Generate Quick Picks"}
                </Button>
                <Button type="reset" variant="secondary">
                  Reset
                </Button>
              </ButtonGroup>
            </Form>
          </Col>
        </Row>
      </section>
    </React.Fragment>
  );
};

export default LotteryQPForm;
