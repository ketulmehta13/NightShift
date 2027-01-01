/** Ten invented websites. They differ in words, addresses and how they report errors. */
export type Project = {
  name: string;
  /** Step name, button, method, address, and the text that appears when it worked. */
  actions: [step: string, button: string, method: string, api: string, done: string][];
  /** Step name, link text and address. */
  links: [step: string, link: string, path: string][];
  login: { step: string; path: string; field: string; button: string; inside: string };
  errorBody: string;
  errorText: string;
};

export const projects: Project[] = [
  {
    name: "Corner Bakery",
    actions: [
      ["Order a cake", "Place order", "POST", "/api/orders", "Order received"],
      ["Check opening hours", "Show hours", "GET", "/api/hours", "Open today until 18:00"],
      ["Add bread to the basket", "Add to basket", "POST", "/api/basket/items", "1 item in your basket"],
    ],
    links: [["Open the menu", "Menu", "/menu"], ["Read about allergies", "Allergies", "/menu/allergies"], ["Find the shop", "Find us", "/find-us"]],
    login: { step: "Log in as a customer", path: "/login", field: "Email", button: "Log in", inside: "Your orders" },
    errorBody: '{"error":"Something went wrong"}', errorText: "Sorry, something went wrong",
  },
  {
    name: "Trail Finder",
    actions: [
      ["Search trails", "Search", "GET", "/v1/trails?q=lake", "12 trails found"],
      ["Save a favourite", "Save trail", "PUT", "/v1/favourites/42", "Saved to favourites"],
      ["Load the weather", "Weather", "GET", "/v1/weather/42", "Sunny, 18 degrees"],
    ],
    links: [["Open a trail page", "Lake loop", "/trails/lake-loop"], ["Open the map", "Map", "/map"], ["Open safety tips", "Safety tips", "/guides/safety"]],
    login: { step: "Sign in", path: "/sign-in", field: "Username", button: "Sign in", inside: "My trails" },
    errorBody: '{"code":"INTERNAL","message":"Unhandled exception"}', errorText: "Could not load data",
  },
  {
    name: "Team Ledger",
    actions: [
      ["Create an invoice", "Create invoice", "POST", "/graphql/createInvoice", "Invoice INV-204 created"],
      ["Export to CSV", "Export", "POST", "/exports", "Your export is ready"],
      ["Show this month's total", "Calculate", "GET", "/reports/monthly", "Total: 4,210.00"],
    ],
    links: [["Open pricing", "Pricing", "/pricing"], ["Open the changelog", "Changelog", "/changelog"], ["Open terms", "Terms of service", "/legal/terms"]],
    login: { step: "Open the workspace", path: "/auth", field: "Work email", button: "Continue", inside: "Workspace" },
    errorBody: '{"errors":[{"message":"resolver failed"}]}', errorText: "Request failed",
  },
  {
    name: "Green Library",
    actions: [
      ["Reserve a book", "Reserve", "POST", "/services/reservations", "Reserved for you"],
      ["Look up an author", "Look up", "GET", "/services/authors/17", "31 books by this author"],
      ["Renew a loan", "Renew", "PATCH", "/services/loans/9", "Renewed for two weeks"],
    ],
    links: [["Visit the children's section", "Children", "/sections/children"], ["Read the house rules", "Rules", "/rules"], ["See events", "Events", "/events"]],
    login: { step: "Use a library card", path: "/card", field: "Card number", button: "Enter", inside: "Your loans" },
    errorBody: "Internal Server Error", errorText: "The service is unavailable",
  },
  {
    name: "Pixel Gallery",
    actions: [
      ["Like a photo", "Like", "POST", "/photos/88/like", "You like this"],
      ["Load more photos", "More", "GET", "/photos?after=20", "Showing 40 photos"],
      ["Write a comment", "Post comment", "POST", "/photos/88/comments", "Comment added"],
    ],
    links: [["Open an album", "Summer", "/albums/summer"], ["Open a photographer", "Photographer", "/people/ana"], ["Open licences", "Licences", "/help/licences"]],
    login: { step: "Enter the studio", path: "/studio/enter", field: "Account", button: "Enter studio", inside: "Studio" },
    errorBody: '{"ok":false}', errorText: "Oops",
  },
  {
    name: "City Clinic",
    actions: [
      ["Book an appointment", "Book", "POST", "/booking/slots", "Your appointment is booked"],
      ["See free times", "Free times", "GET", "/booking/slots/free", "5 free times"],
      ["Ask for a call back", "Call me back", "POST", "/contact/callback", "We will call you"],
    ],
    links: [["Meet the doctors", "Doctors", "/doctors"], ["Read the privacy notice", "Privacy notice", "/privacy-notice"], ["Get directions", "Directions", "/directions"]],
    login: { step: "Open patient records", path: "/portal", field: "Patient number", button: "Open portal", inside: "Patient portal" },
    errorBody: '{"status":"error","reason":"database unavailable"}', errorText: "Please try again later",
  },
  {
    name: "Quiz Night",
    actions: [
      ["Start a quiz", "Start", "POST", "/rpc/start", "Question 1 of 10"],
      ["Answer a question", "Submit answer", "POST", "/rpc/answer", "Correct"],
      ["Show the leaderboard", "Leaderboard", "GET", "/rpc/leaderboard", "Top 10 players"],
    ],
    links: [["Open quiz rules", "How to play", "/how-to-play"], ["Open a category", "History", "/quizzes/history"], ["Open the archive", "Archive", "/archive"]],
    login: { step: "Join as a host", path: "/host", field: "Host code", button: "Join", inside: "Host room" },
    errorBody: "null", errorText: "Error",
  },
  {
    name: "Seed Market",
    actions: [
      ["Add seeds to the cart", "Add to cart", "POST", "/shop/cart", "Cart (1)"],
      ["Apply a voucher", "Apply", "POST", "/shop/voucher", "10% off"],
      ["Check the stock", "In stock?", "GET", "/shop/stock/tomato", "26 left"],
    ],
    links: [["Browse vegetables", "Vegetables", "/c/vegetables"], ["Read the growing guide", "Growing guide", "/blog/growing-guide"], ["Open shipping costs", "Shipping", "/info/shipping"]],
    login: { step: "Open my account", path: "/account/access", field: "E-mail address", button: "Go", inside: "Hello again" },
    errorBody: '{"detail":"upstream timed out"}', errorText: "We could not do that",
  },
  {
    name: "Task Harbor",
    actions: [
      ["Add a task", "Add task", "POST", "/trpc/task.add", "Task added"],
      ["Finish a task", "Done", "POST", "/trpc/task.finish", "0 tasks left"],
      ["Filter by person", "Mine", "GET", "/trpc/task.list", "3 tasks for you"],
    ],
    links: [["Open integrations", "Integrations", "/integrations"], ["Open the docs", "Docs", "/docs/start"], ["See the roadmap", "Roadmap", "/roadmap"]],
    login: { step: "Start a session", path: "/session/new", field: "Team email", button: "Start", inside: "Board" },
    errorBody: '{"error":{"code":-32603,"message":"INTERNAL_SERVER_ERROR"}}', errorText: "Something broke",
  },
  {
    name: "Radio Archive",
    actions: [
      ["Play a show", "Play", "GET", "/stream/token", "Now playing"],
      ["Vote for a show", "Vote", "POST", "/votes", "Thanks for voting"],
      ["Find a show by date", "Find", "GET", "/shows/by-date/2026-05-01", "2 shows on this day"],
    ],
    links: [["Open the schedule", "Schedule", "/schedule"], ["Open a presenter", "Presenters", "/presenters"], ["Open the press page", "Press", "/press"]],
    login: { step: "Member login", path: "/members", field: "Member name", button: "Let me in", inside: "Members only" },
    errorBody: "<html><body>502 Bad Gateway</body></html>", errorText: "No signal",
  },
];
