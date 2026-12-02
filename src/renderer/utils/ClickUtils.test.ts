import { AttachClickListener, RemoveClickListener } from "./ClickUtils";
import { makeContainer } from "../../test-utils";

const at = (x: number, y: number): any => ({ global: { x, y } });

describe("AttachClickListener", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("makes the container interactive", () => {
    const c = makeContainer();
    AttachClickListener(c, jest.fn());
    expect(c.interactive).toBe(true);
    expect(c.interactiveChildren).toBe(true);
  });

  it("fires the press callback on a quick down/up", () => {
    const c = makeContainer();
    const press = jest.fn();
    const long = jest.fn();
    AttachClickListener(c, press, long);
    c.emit("mousedown", at(0, 0));
    c.emit("mouseup", at(0, 0));
    expect(press).toHaveBeenCalledTimes(1);
    expect(long).not.toHaveBeenCalled();
  });

  it("fires the long-press callback after 500ms and suppresses the press", () => {
    const c = makeContainer();
    const press = jest.fn();
    const long = jest.fn();
    AttachClickListener(c, press, long);
    c.emit("mousedown", at(0, 0));
    jest.advanceTimersByTime(499);
    expect(long).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(long).toHaveBeenCalledTimes(1);
    c.emit("mouseup", at(0, 0));
    expect(press).not.toHaveBeenCalled();
  });

  it("treats a pointer moved more than 20px as a drag, not a press", () => {
    const c = makeContainer();
    const press = jest.fn();
    AttachClickListener(c, press);
    c.emit("mousedown", at(0, 0));
    c.emit("mouseup", at(30, 0));
    expect(press).not.toHaveBeenCalled();
  });

  it("still counts small jitter as a press", () => {
    const c = makeContainer();
    const press = jest.fn();
    AttachClickListener(c, press);
    c.emit("mousedown", at(0, 0));
    c.emit("mouseup", at(10, 10));
    expect(press).toHaveBeenCalledTimes(1);
  });

  it("reads legacy event.data.global positions", () => {
    const c = makeContainer();
    const press = jest.fn();
    AttachClickListener(c, press);
    c.emit("touchstart", <any>{ data: { global: { x: 0, y: 0 } } });
    c.emit("touchend", <any>{ data: { global: { x: 100, y: 0 } } });
    expect(press).not.toHaveBeenCalled();
  });

  it("removes its up-listeners after release so a stray mouseup does nothing", () => {
    const c = makeContainer();
    const press = jest.fn();
    AttachClickListener(c, press);
    c.emit("mousedown", at(0, 0));
    c.emit("mouseup", at(0, 0));
    c.emit("mouseup", at(0, 0));
    expect(press).toHaveBeenCalledTimes(1);
  });
});

describe("RemoveClickListener", () => {
  it("detaches the press handlers", () => {
    const c = makeContainer();
    const press = jest.fn();
    AttachClickListener(c, press);
    RemoveClickListener(c);
    c.emit("mousedown", at(0, 0));
    c.emit("mouseup", at(0, 0));
    expect(press).not.toHaveBeenCalled();
  });
});
