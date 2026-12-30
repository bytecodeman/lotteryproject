import React from "react";
import { Alert, Form } from "react-bootstrap";

const CustomGameFields = ({ description, question, onChange }) => (
  <Form.Group controlId="description" className="mb-4">
    <Form.Label>Describe your game</Form.Label>
    {question && (
      <Alert variant="info">
        {question} <strong>Add the answer below, then generate again.</strong>
      </Alert>
    )}
    <Form.Control
      as="textarea"
      rows={5}
      name="description"
      maxLength={500}
      placeholder="Example: Pick 5 numbers from 1 to 50 with no repeats, plus one extra number from 1 to 10. Give me 3 picks."
      value={description}
      onChange={onChange}
    />
    <Form.Text>
      Say how many numbers, the highest number, whether numbers can repeat,
      whether there is an extra number, and how many picks you want. AI (Claude)
      reads your description, and we keep it in our usage log. The numbers are
      drawn at random by our own server.
    </Form.Text>
  </Form.Group>
);

export default CustomGameFields;
