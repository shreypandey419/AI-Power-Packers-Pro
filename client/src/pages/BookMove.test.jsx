import { useEffect } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BookMove from "./BookMove";
import CustomerProtectedRoute from "../components/routes/CustomerProtectedRoute";
import useABTest from "../hooks/useABTest";
import useAI from "../hooks/useAI";
import useFeatureFlags from "../hooks/useFeatureFlags";
import { createBooking } from "../services/bookingService";
import { getProfile } from "../services/profileService";
import toast from "react-hot-toast";

vi.mock("../hooks/useABTest", () => ({ default: vi.fn() }));
vi.mock("../hooks/useAI", () => ({ default: vi.fn() }));
vi.mock("../hooks/useFeatureFlags", () => ({ default: vi.fn() }));
vi.mock("../services/bookingService", () => ({ createBooking: vi.fn() }));
vi.mock("../services/profileService", () => ({ getProfile: vi.fn() }));
vi.mock("react-hot-toast", () => ({
  default: { error: vi.fn(), success: vi.fn() },
}));

const controlAssignment = { variant: "control", loading: false, error: null };
const experimentAssignment = { variant: "experiment", loading: false, error: null };
const isEnabled = vi.fn(() => true);
const setConfirmBooking = vi.fn();

function LocationCapture({ locations }) {
  const location = useLocation();
  useEffect(() => {
    locations.push(location.pathname);
  }, [location.pathname, locations]);
  return null;
}

function renderBooking({ protectedRoute = false } = {}) {
  const locations = [];
  const tree = () => {
    const bookingPage = protectedRoute
      ? <CustomerProtectedRoute><BookMove /></CustomerProtectedRoute>
      : <BookMove />;

    return (
      <MemoryRouter initialEntries={["/book-move"]}>
        <LocationCapture locations={locations} />
        <Routes>
          <Route path="/book-move" element={bookingPage} />
          <Route path="/profile" element={<div>Profile page</div>} />
          <Route path="/booking-success" element={<div>Booking success page</div>} />
          <Route path="/signin" element={<div>Sign in page</div>} />
        </Routes>
      </MemoryRouter>
    );
  };
  const view = render(tree());
  return { ...view, locations, rerenderBooking: () => view.rerender(tree()) };
}

function input(name) {
  const element = document.querySelector(`[name="${name}"]`);
  if (!element) throw new Error(`Missing input ${name}`);
  return element;
}

function fillRequiredFields() {
  fireEvent.change(input("movingFrom"), { target: { name: "movingFrom", value: "Pune" } });
  fireEvent.change(input("movingTo"), { target: { name: "movingTo", value: "Mumbai" } });
  fireEvent.change(input("shiftingDate"), { target: { name: "shiftingDate", value: "2030-05-20" } });
}

describe("BookMove A/B integration", () => {
  beforeEach(() => {
    localStorage.clear();
    isEnabled.mockReturnValue(true);
    useABTest.mockReturnValue(controlAssignment);
    useAI.mockReturnValue({
      bookingData: null,
      confirmBooking: false,
      setConfirmBooking,
    });
    useFeatureFlags.mockReturnValue({ isEnabled });
    createBooking.mockResolvedValue({ booking: { _id: "booking-1" } });
    // Default: persisted profile WITH phone (existing local-user behavior).
    getProfile.mockResolvedValue({ user: { phone: "+91-0000000000" } });
  });

  afterEach(() => cleanup());

  it("shows the existing booking experience for control", () => {
    renderBooking();

    expect(screen.getByRole("heading", { name: "Book Your Move" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Moving From")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check Estimated Price" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Booking progress" })).toBeNull();
    expect(useABTest).toHaveBeenCalledWith("booking_experience");
  });

  it("shows the wizard for an experiment assignment", () => {
    useABTest.mockReturnValue(experimentAssignment);
    renderBooking();

    expect(screen.getByRole("list", { name: "Booking progress" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Step 1 of 3: Locations" })).toBeTruthy();
  });

  it.each([
    ["loading", { variant: "experiment", loading: true, error: null }],
    ["API error", { variant: "experiment", loading: false, error: new Error("offline") }],
    ["unknown", { variant: "rollout", loading: false, error: null }],
    ["missing", { variant: undefined, loading: false, error: null }],
  ])("uses control when assignment is %s", (_name, assignment) => {
    useABTest.mockReturnValue(assignment);
    renderBooking();

    expect(screen.getByPlaceholderText("Moving From")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Booking progress" })).toBeNull();
  });

  it("adopts the assigned experiment if it resolves before interaction", () => {
    useABTest.mockReturnValue({ variant: "control", loading: true, error: null });
    const view = renderBooking();
    expect(screen.getByPlaceholderText("Moving From")).toBeTruthy();

    useABTest.mockReturnValue(experimentAssignment);
    view.rerenderBooking();

    expect(screen.getByRole("heading", { name: "Step 1 of 3: Locations" })).toBeTruthy();
  });

  it("keeps the control presentation and its form values if assignment resolves after interaction", () => {
    useABTest.mockReturnValue({ variant: "control", loading: true, error: null });
    const view = renderBooking();
    fireEvent.change(input("movingFrom"), { target: { name: "movingFrom", value: "Pune" } });

    useABTest.mockReturnValue(experimentAssignment);
    view.rerenderBooking();

    expect(screen.getByPlaceholderText("Moving From").value).toBe("Pune");
    expect(screen.queryByRole("list", { name: "Booking progress" })).toBeNull();
  });

  it("preserves wizard form values across next and previous navigation", () => {
    useABTest.mockReturnValue(experimentAssignment);
    renderBooking();
    fireEvent.change(input("movingFrom"), { target: { name: "movingFrom", value: "Pune" } });
    fireEvent.change(input("movingTo"), { target: { name: "movingTo", value: "Mumbai" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByRole("heading", { name: "Step 2 of 3: Move details" })).toBeTruthy();
    fireEvent.change(input("houseType"), { target: { name: "houseType", value: "2 BHK" } });
    fireEvent.change(input("shiftingDate"), { target: { name: "shiftingDate", value: "2030-05-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByText("Mumbai")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(input("houseType").value).toBe("2 BHK");
    expect(input("shiftingDate").value).toBe("2030-05-20");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(input("movingFrom").value).toBe("Pune");
    expect(input("movingTo").value).toBe("Mumbai");
  });

  it("preserves validation and blocks wizard advancement for missing locations", () => {
    useABTest.mockReturnValue(experimentAssignment);
    renderBooking();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByRole("heading", { name: "Step 1 of 3: Locations" })).toBeTruthy();
    expect(toast.error).toHaveBeenCalledWith("Please enter Moving From location");
    expect(createBooking).not.toHaveBeenCalled();
  });

  it("validates matching locations and a missing date before advancing wizard steps", () => {
    useABTest.mockReturnValue(experimentAssignment);
    renderBooking();
    fireEvent.change(input("movingFrom"), { target: { name: "movingFrom", value: "Pune" } });
    fireEvent.change(input("movingTo"), { target: { name: "movingTo", value: "pune" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(toast.error).toHaveBeenCalledWith("Moving From and Moving To cannot be the same");

    fireEvent.change(input("movingTo"), { target: { name: "movingTo", value: "Mumbai" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Step 2 of 3: Move details" })).toBeTruthy();
    expect(toast.error).toHaveBeenCalledWith("Please select shifting date");
    expect(createBooking).not.toHaveBeenCalled();
  });

  it("redirects to Profile without calling the booking API when phone is missing", async () => {
    getProfile.mockResolvedValue({ user: { phone: "" } });
    const { locations } = renderBooking();
    fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Booking" }));

    await waitFor(() => expect(screen.getByText("Profile page")).toBeTruthy());
    expect(toast.error).toHaveBeenCalledWith(
      "Please complete your phone number in your profile before booking.",
    );
    expect(createBooking).not.toHaveBeenCalled();
    expect(locations.filter((path) => path === "/profile")).toHaveLength(1);
    const draft = JSON.parse(sessionStorage.getItem("bookmove_draft"));
    expect(draft.movingFrom).toBe("Pune");
    expect(draft.movingTo).toBe("Mumbai");
  });

  it("restores the preserved draft when returning from Profile", async () => {
    sessionStorage.setItem(
      "bookmove_draft",
      JSON.stringify({
        movingFrom: "Pune",
        movingTo: "Mumbai",
        houseType: "2 BHK",
        shiftingDate: "2030-05-20",
        packing: true,
        insurance: false,
      }),
    );
    renderBooking();

    await waitFor(() => expect(input("movingFrom").value).toBe("Pune"));
    expect(input("movingTo").value).toBe("Mumbai");
    expect(input("houseType").value).toBe("2 BHK");
    expect(sessionStorage.getItem("bookmove_draft")).toBeNull();
  });

  it("books successfully for a Google user whose saved profile now has a phone", async () => {
    getProfile.mockResolvedValue({ user: { phone: "+91-1111111111" } });
    renderBooking();
    fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Booking" }));

    await waitFor(() => expect(screen.getByText("Booking success page")).toBeTruthy());
    expect(createBooking).toHaveBeenCalledOnce();
  });

  it("uses the existing booking payload and navigates exactly once on success", async () => {
    const { locations } = renderBooking();
    fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Booking" }));

    await waitFor(() => expect(screen.getByText("Booking success page")).toBeTruthy());
    expect(createBooking).toHaveBeenCalledOnce();
    expect(createBooking).toHaveBeenCalledWith({
      movingFrom: "Pune",
      movingTo: "Mumbai",
      houseType: "1 BHK",
      shiftingDate: "2030-05-20",
      packing: false,
      insurance: false,
      estimatedPrice: 3500,
    });
    expect(locations.filter((path) => path === "/booking-success")).toHaveLength(1);
  });

  it("keeps manual booking available when AI features are disabled", async () => {
    isEnabled.mockReturnValue(false);
    useAI.mockReturnValue({
      bookingData: {
        movingFrom: "AI location",
        movingTo: "AI destination",
        houseType: "4 BHK",
      },
      confirmBooking: false,
      setConfirmBooking,
    });

    renderBooking();
    expect(input("movingFrom").value).toBe("");
    expect(input("movingTo").value).toBe("");
    fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Booking" }));

    await waitFor(() => expect(screen.getByText("Booking success page")).toBeTruthy());
    expect(createBooking).toHaveBeenCalledOnce();
  });

  it("submits the same booking payload from the wizard review step", async () => {
    useABTest.mockReturnValue(experimentAssignment);
    renderBooking();
    fireEvent.change(input("movingFrom"), { target: { name: "movingFrom", value: "Pune" } });
    fireEvent.change(input("movingTo"), { target: { name: "movingTo", value: "Mumbai" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.change(input("shiftingDate"), { target: { name: "shiftingDate", value: "2030-05-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Booking" }));

    await waitFor(() => expect(screen.getByText("Booking success page")).toBeTruthy());
    expect(createBooking).toHaveBeenCalledOnce();
    expect(createBooking).toHaveBeenCalledWith({
      movingFrom: "Pune",
      movingTo: "Mumbai",
      houseType: "1 BHK",
      shiftingDate: "2030-05-20",
      packing: false,
      insurance: false,
      estimatedPrice: 3500,
    });
  });

  it("continues to prefill the form from the AI booking assistant", async () => {
    useAI.mockReturnValue({
      bookingData: {
        movingFrom: "Jaipur",
        movingTo: "Delhi",
        houseType: "3 BHK",
        shiftingDate: "2030-06-10",
        packing: true,
        insurance: true,
      },
      confirmBooking: false,
      setConfirmBooking,
    });
    renderBooking();

    await waitFor(() => expect(input("movingFrom").value).toBe("Jaipur"));
    expect(input("movingTo").value).toBe("Delhi");
    expect(input("houseType").value).toBe("3 BHK");
    expect(input("shiftingDate").value).toBe("2030-06-10");
    expect(input("packing").checked).toBe(true);
    expect(input("insurance").checked).toBe(true);
    expect(screen.getByText("₹ 11,500")).toBeTruthy();
  });

  it("prevents rapid duplicate booking requests", async () => {
    let resolveBooking;
    createBooking.mockImplementation(() => new Promise((resolve) => { resolveBooking = resolve; }));
    renderBooking();
    fillRequiredFields();
    const confirm = screen.getByRole("button", { name: "Confirm Booking" });

    act(() => {
      confirm.click();
      confirm.click();
    });
    // The profile gate is async: wait for it to resolve, then exactly one call.
    await waitFor(() => expect(createBooking).toHaveBeenCalledOnce());

    await act(async () => {
      resolveBooking({ booking: { _id: "booking-1" } });
    });
  });

  it("releases the submission lock after a failed request", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    createBooking.mockRejectedValueOnce(new Error("failed"));
    renderBooking();
    fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Booking" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Booking Failed"));
    createBooking.mockResolvedValueOnce({ booking: { _id: "booking-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm Booking" }));

    await waitFor(() => expect(createBooking).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Booking Created Successfully"));
    expect(screen.getByText("Booking success page")).toBeTruthy();
  });

  it("does not submit while navigating between wizard steps", () => {
    useABTest.mockReturnValue(experimentAssignment);
    renderBooking();
    fireEvent.change(input("movingFrom"), { target: { name: "movingFrom", value: "Pune" } });
    fireEvent.change(input("movingTo"), { target: { name: "movingTo", value: "Mumbai" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));

    expect(createBooking).not.toHaveBeenCalled();
  });

  it("keeps the booking route protected", () => {
    renderBooking({ protectedRoute: true });

    expect(screen.getByText("Sign in page")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Moving From")).toBeNull();
  });
});
