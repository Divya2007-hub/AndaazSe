// Run manually with Playwright and the local development servers. Creates one QA account.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({
    channel: "msedge",
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  try {
    const p = await b.newPage({
      viewport: process.env.DESKTOP
        ? { width: 1366, height: 900 }
        : { width: 390, height: 844 },
    });
    p.setDefaultTimeout(30000);
    const shot = async (name) => {
      const folder = process.env.SCREENSHOTS;
      if (!folder) return;
      require("fs").mkdirSync(folder, { recursive: true });
      for (const width of [1366, 390]) {
        await p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await p.evaluate(async () => {
          scrollTo(0, 0);
          await document.fonts.ready;
          await Promise.all(
            Array.from(document.images, (i) => i.decode().catch(() => {})),
          );
        });
        await p.waitForTimeout(400);
        if (
          await p.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          )
        )
          throw Error("Overflow on " + name);
        await p.screenshot({
          path: folder + "/" + name + "-" + width + ".png",
          fullPage: true,
        });
      }
    };
    const providers = [];
    p.on("response", async (response) => {
      if (
        response.request().method() === "POST" &&
        response.url().endsWith("/segments") &&
        response.ok()
      ) {
        const result = await response.json();
        providers.push(result.proposals[0]?.provider);
      }
    });
    p.on("pageerror", console.log);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const field = (name) => p.getByLabel(name).first();
    await p.addInitScript(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data) => {
          window.sharedRecipe = data.text;
        },
      });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.copiedRecipe = text;
          },
        },
      });
      window.print = () => {
        window.printCalled = true;
      };
      navigator.mediaDevices.getUserMedia = async (opts) => {
        if (!opts.audio || Object.keys(opts).length !== 1)
          throw Error("Unexpected input request");
        const ctx = (window.testAudio = new AudioContext());
        const dest = ctx.createMediaStreamDestination();
        const zero = ctx.createConstantSource();
        zero.offset.value = 0;
        zero.connect(dest);
        zero.start();
        await ctx.resume();
        return dest.stream;
      };
      window.SpeechRecognition = class {
        start() {
          setTimeout(
            () =>
              this.onresult({
                results: [
                  "मैंने एक किलो गाजर ली है।",
                  "Add sugar to taste.",
                  "धीमी आंच पर पकाना।",
                ].map((transcript) => ({ isFinal: true, 0: { transcript } })),
              }),
            200,
          );
        }
        stop() {
          this.onend();
        }
        abort() {
          this.onend();
        }
      };
    });
    await p.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle" });
    await shot("home");
    await click("Add 200 g carrots");
    await click("Reset example");
    await p.getByRole("link", { name: "Start Recording" }).first().click();
    await click("Create account");
    await field("Username").fill("test" + Date.now());
    await field("Password").fill(crypto.randomUUID());
    await click("Register");
    await p.getByRole("button", { name: "New recording" }).waitFor();
    await click("New recording");
    await field("Language").waitFor();
    await shot("record");
    await p.getByText("Personal measurements & recipe sources").click();
    await p.getByText("My bowls, spoons & preferences").click();
    await field("Profile name").fill("Nani");
    await click("Apply profile");
    await p.getByText("Measurements for Nani").waitFor();
    await p.getByText("Personal measurements & recipe sources").click();
    await p.getByText("Recording options & privacy", { exact: true }).click();
    await field("Transcription").selectOption("browser");
    await p.getByText("Recording options & privacy", { exact: true }).click();
    await field("I agree to record").check();
    await click("Start Recording");
    await p.getByText("1 kg", { exact: true }).first().waitFor();
    await p.getByText("धीमी आंच पर पकाना।").first().waitFor();
    await p.getByText(/Still listening/).waitFor();
    await p.getByText("Suggested", { exact: true }).first().waitFor();
    await shot("listening");
    await click("End Recording");
    await click("Edit Recipe");
    await field("Recipe title").fill("Gajar Ka Halwa");
    await p.getByText("More about the recipe").click();
    await field("Category").fill("Sweet");
    await field("Family member").fill("Nani");
    await p.getByRole("dialog").getByLabel("Servings").fill("4");
    await field("Cooking duration").fill("40 minutes");
    await field("Traditional tips").fill("Stir gently and keep the heat low.");
    await click("Apply changes");
    await field("I’ve reviewed").check();
    await click("Save Recipe");
    await p.waitForURL("**/recipe/*");
    await p
      .locator("article")
      .getByText(/धीमी आंच/)
      .first()
      .waitFor();
    await p
      .getByRole("button", { name: "Download PDF", exact: true })
      .first()
      .waitFor();
    await shot("recipe");
    await click("Share Recipe");
    if (!(await p.evaluate(() => window.sharedRecipe?.includes("Suggested"))))
      throw Error("Missing shared estimate label");
    await p.getByText("More options", { exact: true }).click();
    await click("Copy recipe");
    await click("Print recipe");
    let privateUploads = 0;
    await p.route("**/documents?consent=true", async (route) => {
      privateUploads++;
      await route.fulfill({ status: 200, json: { saved: true } });
    });
    p.once("dialog", (dialog) => dialog.dismiss());
    await click("Save a private copy online");
    if (privateUploads) throw Error("Unexpected upload without consent");
    p.once("dialog", (dialog) => dialog.accept());
    await click("Save a private copy online");
    await p.getByText("Both files saved privately.").waitFor();
    if (privateUploads !== 1) throw Error("Missing upload with consent");
    if (
      !(await p.evaluate(
        () => window.copiedRecipe === window.sharedRecipe && window.printCalled,
      ))
    )
      throw Error("Export action failed");
    await p.getByText("More options", { exact: true }).click();
    await p.getByText("Original words & recordings").click();
    await p
      .locator("details[open]")
      .getByText("Add sugar to taste.")
      .first()
      .waitFor();
    await p.getByText("Original words & recordings").click();
    await click("How we estimated sugar");
    await p.getByRole("dialog").getByText(/175 g/).first().waitFor();
    await click("Close");
    const download = p.waitForEvent("download");
    await click("Download PDF");
    const file = await download;
    const path = require("path").join(
      require("os").tmpdir(),
      "andaaz-test-" + Date.now() + ".pdf",
    );
    await file.saveAs(path);
    const bytes = require("fs").readFileSync(path);
    if (bytes.subarray(0, 4).toString() !== "%PDF") throw Error("Invalid PDF");
    console.log(
      "Pass · audio, silence, review, save and PDF",
      bytes.length,
      path,
    );
    await p.getByText("← Family Cookbook").click();
    await p.getByText("Open Recipe", { exact: false }).first().waitFor();
    await shot("cookbook");
    await field("Search recipes").fill("sugar");
    await p.locator(".book").first().waitFor();
    await field("Search recipes").fill("");
    await click("Favorite Gajar Ka Halwa");
    await p.locator(".heart[aria-pressed=true]").waitFor();
    await click("Favorites");
    await p.getByText("Open Recipe", { exact: false }).first().click();
    await p.waitForURL("**/recipe/*");
    await p.getByRole("link", { name: "Edit Recipe" }).click();
    await p.getByRole("dialog").waitFor();
    if ((await field("Family member").inputValue()) !== "Nani")
      throw Error("Edit lost family metadata");
    await click("Close");
    await p.goto("http://127.0.0.1:5173/studio");
    await click("New recording");
    await p.getByText("Recording options & privacy", { exact: true }).click();
    await field("Transcription").selectOption("demo");
    await click("Try the sample");
    await p.waitForURL("**/review/*");
    await p.getByRole("button", { name: "Edit Recipe", exact: true }).waitFor();
    const body = (await p.locator("body").innerText()).replace(/\s+/g, " ");
    for (const pattern of [
      /Gajar Ka Halwa/i,
      /carrots.*2 bowls/i,
      /ghee.*2 spoons/i,
      /sugar.*Quantity needed/i,
      /milk.*Quantity needed/i,
      /jab tak doodh achhe se reduce/i,
    ]) {
      if (!pattern.test(body)) throw Error("Missing demo result " + pattern);
    }
    console.log("Master commentary passed");
    await shot("review");
    await click("Edit sugar");
    await field("Amount").fill("80");
    await click("Confirm measurement");
    await p.getByText("80 g", { exact: true }).first().waitFor();
    await field("I’ve reviewed").check();
    await click("Save Recipe");
    await p.waitForURL("**/recipe/*");
    await p.getByText("80 g", { exact: true }).first().waitFor();
    await p.goto("http://127.0.0.1:5173/studio");
    await click("New recording");
    // Replace only the audio transport. No PCM can reach an AWS worker.
    await p.evaluate(() => {
      const RealSocket = window.WebSocket;
      window.WebSocket = class extends EventTarget {
        static OPEN = 1;
        readyState = 1;
        bufferedAmount = 0;
        constructor(url, protocols) {
          super();
          if (!String(url).includes("/audio/"))
            return new RealSocket(url, protocols);
          window.blocks = 0;
          setTimeout(() => this.emit({ type: "connected" }), 0);
        }
        emit(message) {
          this.onmessage?.({ data: JSON.stringify(message) });
        }
        send(data) {
          if (data === "finish") {
            this.emit({ type: "final", id: "2", text: "Cook until soft." });
            this.emit({ type: "ended" });
          } else if (data.byteLength === 3200 && ++window.blocks === 3) {
            this.emit({ type: "partial", text: "I added" });
            this.emit({
              type: "final",
              id: "1",
              text: "I added 1 kg carrots.",
            });
          }
        }
        close() {
          this.readyState = 3;
          this.dispatchEvent(new Event("close"));
        }
      };
    });
    let uploaded = 0;
    await p.route("**/audio", async (route) => {
      if (route.request().method() !== "POST") return route.abort();
      uploaded = route.request().postDataBuffer()?.length || 0;
      await route.fulfill({ status: 200, json: { saved: true } });
    });
    await p.getByText("Recording options & privacy", { exact: true }).click();
    await field("Transcription").selectOption("amazon");
    await field("Save my original audio").check();
    await field("Language").selectOption("en-IN");
    await field("I agree to record").check();
    await click("Start Recording");
    await p.getByText("1 kg", { exact: true }).first().waitFor();
    await click("End Recording");
    await p.getByRole("button", { name: "Edit Recipe", exact: true }).waitFor();
    await p
      .getByText(/Cook until soft/i)
      .first()
      .waitFor();
    await click("Edit carrots");
    await p
      .getByRole("dialog")
      .getByLabel(/Amount/)
      .fill("2");
    await click("Apply correction");
    await p.getByText("2 kg", { exact: true }).first().waitFor();
    if (!uploaded)
      throw Error("No recorded bytes received by simulated storage");
    console.log(
      "Simulated Transcribe socket and final segment passed. Intercepted audio bytes",
      uploaded,
    );
    console.log("Segment providers", providers);
    if (process.env.REQUIRE_GEMINI) {
      // Only the two consented recording sessions can send transcripts.
      if (
        providers.length !== 6 ||
        providers[3] !== "Local rules (fallback)" ||
        ![0, 1, 2, 4, 5].every((i) =>
          providers[i]?.startsWith("Strands Gemini"),
        )
      )
        throw Error("Expected five Gemini calls and local sample processing");
    }
    if (
      process.env.REQUIRE_OLLAMA &&
      (providers.length !== 6 ||
        !providers.every((x) => x?.startsWith("Strands Ollama")))
    )
      throw Error("Expected six model-driven segment results");
  } finally {
    await b.close();
  }
})();
