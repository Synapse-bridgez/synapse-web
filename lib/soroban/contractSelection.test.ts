import {
  getSelectedContractId,
  setSelectedContractId,
  clearSelectedContractId,
} from "./contractSelection";

const VALID_ID =
  "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const SHORT_ID = "CAAAA";
const WRONG_PREFIX_ID =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

describe("contractSelection", () => {
  beforeEach(() => {
    clearSelectedContractId();
  });

  it("stores a valid 56-character StrKey starting with C", () => {
    const result = setSelectedContractId(VALID_ID);

    expect(result.ok).toBe(true);
    expect(getSelectedContractId()).toBe(VALID_ID);
  });

  it("rejects a short id and keeps the previous selection", () => {
    setSelectedContractId(VALID_ID);

    const result = setSelectedContractId(SHORT_ID);

    expect(result.ok).toBe(false);
    expect(getSelectedContractId()).toBe(VALID_ID);
  });

  it("rejects an id with the wrong prefix and keeps the previous selection", () => {
    setSelectedContractId(VALID_ID);

    const result = setSelectedContractId(WRONG_PREFIX_ID);

    expect(result.ok).toBe(false);
    expect(getSelectedContractId()).toBe(VALID_ID);
  });

  it("rejects an empty string and keeps the previous selection", () => {
    setSelectedContractId(VALID_ID);

    const result = setSelectedContractId("");

    expect(result.ok).toBe(false);
    expect(getSelectedContractId()).toBe(VALID_ID);
  });

  it("rejects whitespace-only input and keeps the previous selection", () => {
    setSelectedContractId(VALID_ID);

    const result = setSelectedContractId("   ");

    expect(result.ok).toBe(false);
    expect(getSelectedContractId()).toBe(VALID_ID);
  });
});
