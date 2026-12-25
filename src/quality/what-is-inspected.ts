/** What Post says when something waits. `number` is the field with the number of the document. */
export const toInspectMessages = (number: string) => {
  const posted = `{{ record.${number} }} is posted. Nobody can use the goods of these lines before they are inspected. Lines that wait: {{ result.to_inspect }}.`;
  return {
    to_inspect: posted,
    to_inspect_and_count_again: `${posted} What it moved may already have been part of a count, so count these again: {{ result.count_again }}.`,
  };
};
