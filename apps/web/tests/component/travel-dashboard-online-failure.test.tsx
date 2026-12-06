import { graphql, HttpResponse } from "msw";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TravelDashboard } from "@/components/travel-dashboard";
import { getDrafts } from "@/lib/offline/drafts";
import { saveTripsCache } from "@/lib/offline/app-cache";
import { SEED_TRIP_ID } from "../fixtures/place";
import { server } from "../mocks/server";
import { renderDashboard } from "../utils/render-dashboard";

vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({
    isLoaded: true,
    getToken: async () => "test-token"
  }),
  SignedIn: ({ children }: { children: React.ReactNode }) => children,
  SignedOut: () => null,
  SignInButton: () => null,
  UserButton: () => null
}));

describe("TravelDashboard online mutation failure", () => {
  beforeEach(() => {
    localStorage.clear();
    saveTripsCache([{ id: SEED_TRIP_ID, title: "Demo Trip", visibility: "private" }]);
  });

  it("falls back to a local draft when createPlace GraphQL fails while online", async () => {
    server.use(
      graphql.mutation("CreatePlace", () =>
        HttpResponse.json({
          errors: [{ message: "Trip not found" }]
        })
      )
    );

    const user = userEvent.setup();
    renderDashboard(<TravelDashboard />, { networkOnline: true });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save place" })).not.toBeDisabled();
    });

    await user.type(screen.getByPlaceholderText("Waterfall"), "Retry later");
    await user.type(screen.getByLabelText("Latitude"), "64.15");
    await user.type(screen.getByLabelText("Longitude"), "-21.67");

    const form = screen.getByPlaceholderText("Waterfall").closest("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    await waitFor(() => {
      expect(getDrafts()).toHaveLength(1);
    });

    const draft = getDrafts()[0];
    expect(draft?.title).toBe("Retry later");
    expect(draft?.tripId).toBe(SEED_TRIP_ID);
  });
});