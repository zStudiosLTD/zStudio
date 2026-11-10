import { EventDispatcher } from "./EventDispatcher";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";

describe("EventDispatcher", () => {
  it("calls every listener for an event with the dispatched data", () => {
    const d = new EventDispatcher();
    const a = jest.fn();
    const b = jest.fn();
    d.addEventListener("x", a);
    d.addEventListener("x", b);
    d.dispatchEvent("x", 42);
    expect(a).toHaveBeenCalledWith(42);
    expect(b).toHaveBeenCalledWith(42);
  });

  it("only calls listeners registered for the dispatched event", () => {
    const d = new EventDispatcher();
    const a = jest.fn();
    d.addEventListener("x", a);
    d.dispatchEvent("y");
    expect(a).not.toHaveBeenCalled();
  });

  it("dispatching an event with no listeners is a no-op", () => {
    expect(() => new EventDispatcher().dispatchEvent("nothing")).not.toThrow();
  });

  it("removeEventListener stops a listener from firing", () => {
    const d = new EventDispatcher();
    const a = jest.fn();
    const b = jest.fn();
    d.addEventListener("x", a);
    d.addEventListener("x", b);
    d.removeEventListener("x", a);
    d.dispatchEvent("x");
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("removing an unknown listener or event does not throw", () => {
    const d = new EventDispatcher();
    d.addEventListener("x", jest.fn());
    expect(() => d.removeEventListener("x", jest.fn())).not.toThrow();
    expect(() => d.removeEventListener("missing", jest.fn())).not.toThrow();
  });

  it("a listener added twice fires twice and is removed once per call", () => {
    const d = new EventDispatcher();
    const a = jest.fn();
    d.addEventListener("x", a);
    d.addEventListener("x", a);
    d.dispatchEvent("x");
    expect(a).toHaveBeenCalledTimes(2);
    d.removeEventListener("x", a);
    d.dispatchEvent("x");
    expect(a).toHaveBeenCalledTimes(3);
  });

  it("destroy releases all listeners", () => {
    const d = new EventDispatcher();
    const a = jest.fn();
    d.addEventListener("x", a);
    d.destroy();
    d.dispatchEvent("x");
    expect(a).not.toHaveBeenCalled();
  });
});

describe("GlobalEventDispatcher", () => {
  it("is a singleton", () => {
    expect(GlobalEventDispatcher.getInstance()).toBe(GlobalEventDispatcher.getInstance());
  });

  it("dispatches like a regular EventDispatcher", () => {
    const g = GlobalEventDispatcher.getInstance();
    const a = jest.fn();
    g.addEventListener("globalTest", a);
    g.dispatchEvent("globalTest", "payload");
    g.removeEventListener("globalTest", a);
    expect(a).toHaveBeenCalledWith("payload");
  });
});
