import "@testing-library/jest-dom";

// Suppress act() warnings for async useEffect cleanup
// This is safe to ignore as tests pass and it's a React Testing Library quirk
const originalError = console.error;
jest.spyOn(console, "error").mockImplementation((...args) => {
  if (
    typeof args[0] === "string" &&
    args[0].includes("Not wrapped in act(...)")
  ) {
    return;
  }
  originalError(...args);
});
