import React, { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import LotteryQPForm from "./LotteryQPForm";
import QuickPickList from "./QuickPickList";

function MainApp({ supportedGames, formData, setFormData, setErrMsg }) {
  const { category } = formData;
  // Lets a slow reply see which category is showing now
  const currentCategory = useRef(category);

  // An error from the previous category no longer applies
  useEffect(() => {
    currentCategory.current = category;
    setErrMsg("");
  }, [category, setErrMsg]);

  const getLotteryInfo = async ({
    number,
    game,
    mustIncludeNumbers,
    desiredPowerBall,
  }) => {
    try {
      const reqData = { number, game, mustIncludeNumbers, desiredPowerBall };
      const response = await fetch(
        `${process.env.REACT_APP_BASEURL}/getquickpicks`,
        {
          method: "POST",
          body: JSON.stringify(reqData),
          headers: {
            "Content-Type": "application/json",
          },
        }
      );

      const responseData = await response.json();
      if (!response.ok) {
        throw new Error(responseData.message);
      }

      setErrMsg("");
      // Keep any changes made while loading, and drop picks for a game that is
      // no longer selected
      setFormData((prev) =>
        prev.game === game ? { ...prev, quickPicks: responseData.qp } : prev
      );
    } catch (error) {
      setErrMsg("GetQuickPicks went wrong: " + error.message);
      setFormData((prev) => ({ ...prev, quickPicks: null }));
    }
  };

  const getCustomPicks = async ({ description }) => {
    let answer = { qp: null, question: "" };
    try {
      // The server requires a fresh, single-use token for every request
      const token = await window.grecaptcha.execute(
        process.env.REACT_APP_RECAPTCHA_SITE_KEY,
        { action: "custompicks" }
      );
      const response = await fetch(
        `${process.env.REACT_APP_BASEURL}/custompicks`,
        {
          method: "POST",
          body: JSON.stringify({ description, token }),
          headers: {
            "Content-Type": "application/json",
          },
        }
      );
      const responseData = await response.json();
      if (!response.ok) {
        throw new Error(responseData.message);
      }
      setErrMsg("");
      answer = responseData;
    } catch (error) {
      if (currentCategory.current === "custom") {
        setErrMsg("Custom game: " + error.message);
      }
    }
    // Drop the answer if the visitor has gone back to the regular games
    setFormData((prev) =>
      prev.category === "custom"
        ? {
            ...prev,
            quickPicks: answer.qp || null,
            question: answer.question || "",
          }
        : prev
    );
  };

  const clearApp = () => {
    setErrMsg("");
    setFormData({
      quickPicks: null,
      number: 1,
      category: "",
      description: "",
      question: "",
      game: "",
      mustIncludeNumbers: "",
      desiredPowerBall: "",
      allowMedia: false,
    });
  };

  return (
    <React.Fragment>
      {formData.quickPicks && (
        <>
          <QuickPickList formData={formData} />
          <Link to="/send" className="btn btn-primary mb-5">
            Email Results
          </Link>
        </>
      )}
      <LotteryQPForm
        supportedGames={supportedGames}
        formData={formData}
        setFormData={setFormData}
        onFormSubmitter={getLotteryInfo}
        onCustomSubmitter={getCustomPicks}
        onFormReset={clearApp}
      />
    </React.Fragment>
  );
}

export default MainApp;
