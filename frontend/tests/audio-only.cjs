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
        window.testSignal = zero;
        zero.start();
        await ctx.resume();
        return dest.stream;
      };
      window.SpeechRecognition = class {
        start() {
          setTimeout(
            () =>
              this.onresult({
                results: (
                  window.replay || [
                    "मैंने एक किलो गाजर ली है।",
                    "Add sugar to taste.",
                    "धीमी आंच पर पकाना।",
                  ]
                ).map((transcript) => ({ isFinal: true, 0: { transcript } })),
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
    const recordingUrl = p.url();
    for (const width of [1366, 390]) {
      await p.setViewportSize({ width, height: 844 });
      await click("Back");
      await p.waitForURL("**/studio");
      await click("Forward");
      await p.waitForURL(recordingUrl);
      await field("Language").waitFor();
    }
    if (
      (await p.locator(".voicePermission input:checked").count()) ||
      (await p
        .getByRole("button", { name: "Start Recording", exact: true })
        .isEnabled())
    )
      throw Error("Consent must be explicit");
    for (const language of ["gu-IN", "en-IN", "multi", "hi-IN"])
      await field("Language").selectOption(language);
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
    if (process.env.RICE_REPLAY) {
      // Prepared speech results, real backend. Requires consented Gemini inference.
      await p.evaluate(() => {
        window.replay = [
          "अब हम चाव अब हम चावल बनाएंगे",
          "जिसमें एक कप चावल डालेंगे।",
          "और दो ग्लास पानी डालेंगे।",
          "और गैस पर चढ़ा के",
          "कुकर बंद कर देना है जब तीन सीटी लगने के बाद",
          "चावल की कुकर की ढक्कन खोलनी है",
        ];
      });
      await click("Start Recording");
      await p
        .locator(".segments")
        .getByText(/तीन सीटी/)
        .first()
        .waitFor();
      const complete = p.waitForResponse(
        (r) => r.url().endsWith("/complete") && r.request().method() === "POST",
        { timeout: 180000 },
      );
      await click("End Recording");
      const result = await (await complete).json();
      await p.waitForURL("**/review/*", { timeout: 180000 });
      console.log(
        result.estimation.dish,
        result.reconciliation.model,
        result.reconciliation.method.map((x) => x.text),
      );
      if (
        !result.reconciliation.model?.startsWith("gemini-") ||
        result.estimation.dish !== "Pressure-Cooked Rice"
      )
        throw Error("Expected Gemini rice assembly");
      const list = await p.locator(".ingredientList").first().innerText();
      console.log(list);
      if (!["1 cup", "2 glasses", "480 ml"].every((s) => list.includes(s)))
        throw Error("Missing quantity");
      await click("Save Recipe");
      await p.waitForURL("**/recipe/*");
      await p
        .locator(".directions")
        .getByText(/whistle|सीटी/i)
        .first()
        .waitFor();
      await p.getByText("Original words & recordings").click();
      await p
        .locator("details[open]")
        .getByText(/दो ग्लास पानी/)
        .first()
        .waitFor();
      const pdf = p.waitForEvent("download");
      await click("Download PDF");
      if (await (await pdf).failure()) throw Error("PDF not downloaded");
      console.log("Saved, original, PDF passed");
      return;
    }
    if (process.env.COMMENTARY_REPLAY) {
      // Real ASR clauses replayed through browser speech callbacks. No live speech service.
      await p.evaluate(() => {
        window.replay = [
          "आज हम गाजर का हलवा बनाएंगे।",
          "उसमें एक केजी गाजर डालेंगे। फिर धीमी आँच में पकने देंगे।",
          "और",
          "थोड़ा लाइक फाइव",
          "थ्री हंड्रेड मूल दूध डालेंगे।",
          "फिर इसको धीमी आँच में पकने देंगे।",
          "फिर त्वो हंड्रेड ग्राम सुगर डालेंगे।",
          "और फिर थोड़ी लाल होने तक पकने देंगे।",
          "और फिर घी डालेंगे।",
          "फिर जब तक गाजर मुलायम ना हो जाए तब तक गाजर पकने देंगे।",
          "और फिर तैयार है हमारा गाजर का हलवा",
        ];
      });
      await click("Start Recording");
      await p
        .locator(".segments")
        .getByText(/त्वो हंड्रेड ग्राम सुगर/)
        .first()
        .waitFor();
      await click("End Recording");
      await p.waitForURL("**/review/*", { timeout: 180000 });
      const list = p.locator(".ingredientList").first();
      const text = await list.innerText();
      console.log(text, providers);
      for (const amount of ["1 kg", "200 g", "300 ml", "51 g"])
        if (!text.includes(amount)) throw Error("Missing " + amount);
      if (await p.locator("form.proposal:visible").count())
        throw Error("Visible proposal");
      await click("Adjust sugar");
      await p
        .getByRole("dialog")
        .getByLabel("Quantity", { exact: true })
        .fill("220");
      await click("Apply ingredient");
      await list.getByText("220 g", { exact: true }).waitFor();
      await click("Save Recipe");
      await p.waitForURL("**/recipe/*");
      await list.getByText("220 g", { exact: true }).waitFor();
      await p.getByText("Original words & recordings").click();
      await p
        .locator("details[open]")
        .getByText(/त्वो हंड्रेड ग्राम सुगर/)
        .first()
        .waitFor();
      const download = p.waitForEvent("download");
      await click("Download PDF");
      if (await (await download).failure()) throw Error("Download failed");
      console.log(
        "Speech replay, consolidated amounts, correction, save, original and PDF passed",
      );
      return;
    }
    await click("Start Recording");
    await p.getByText("1 kg", { exact: true }).first().waitFor();
    await p.getByText("धीमी आंच पर पकाना।").first().waitFor();
    await p.getByText(/Still listening/).waitFor();
    await p.evaluate(() => {
      window.hasSignal = () =>
        document
          .querySelector(".voiceTrace")
          .getContext("2d")
          .getImageData(0, 0, 600, 100)
          .data.some((v) => v !== 0);
      if (window.hasSignal()) throw Error("Activity displayed during silence");
      window.testSignal.offset.value = 0.1;
    });
    await p.waitForFunction(() => window.hasSignal());
    await p.evaluate(() => {
      window.testSignal.offset.value = 0;
    });
    await p.waitForFunction(() => !window.hasSignal());
    if ((await p.getByRole("timer").innerText()).startsWith("00:00"))
      throw Error("Recording clock failed to advance");
    await p.getByText("Suggested", { exact: true }).first().waitFor();
    await click("Back");
    await p.getByText(/Please finish the recording/).waitFor();
    if (p.url() !== recordingUrl) throw Error("Lost active recording");
    await shot("listening");
    await click("End Recording");
    await click("Edit Recipe");
    await field("Recipe title").fill("Gajar Ka Halwa");
    await p.getByText("More about the recipe").click();
    await field("Category").fill("Sweet");
    await field("Family member").fill("Nani");
    await p.getByRole("dialog").getByLabel("Servings").fill("4");
    await field("Cooking duration").fill("40 minutes");
    await field("Traditional tips").fill(
      "धीमी आंच पर पकाना। Stir gently and keep the heat low.",
    );
    await click("Apply changes");
    await click("Adjust carrots");
    await p
      .getByRole("dialog")
      .getByLabel("Quantity", { exact: true })
      .fill("2");
    await p.getByText("Choose your utensil").click();
    for (const [label, capacity] of [
      ["Small bowl", "80"],
      ["Medium bowl", "120"],
      ["Large bowl", "200"],
    ]) {
      await click(label);
      await p.getByLabel(/Measured capacity per/).fill(capacity);
      await p
        .getByText(new RegExp("≈ " + 2 * Number(capacity) + " ml"))
        .first()
        .waitFor();
    }
    await click("Medium bowl");
    await p
      .getByText(/2 × 120 ml ≈ 240 ml/)
      .first()
      .waitFor();
    await click("Apply ingredient");
    await click("Save Recipe");
    await p.waitForURL("**/recipe/*");
    await p
      .locator("article")
      .getByText(/धीमी आ[ँं]च|low (?:heat|flame)|gentle heat/i)
      .first()
      .waitFor();
    await p
      .getByRole("button", { name: "Download PDF", exact: true })
      .first()
      .waitFor();
    await p.locator(".directions li").first().waitFor();
    if (
      /1 kg carrots/i.test(await p.locator(".directions").first().innerText())
    )
      throw Error("Saved steps retained the old measurement");
    await p
      .getByText(/Medium bowl.*120 ml each/)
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
    await p
      .locator("details[open]")
      .getByText("धीमी आंच पर पकाना।", { exact: true })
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
    await p
      .locator('[aria-label="Favorite Gajar Ka Halwa"][aria-pressed=true]')
      .waitFor();
    await click("Favorites");
    await field("Search recipes").fill("Gajar");
    await p.locator(".zSuggestions button").first().click();
    await p.locator(".arrived .zFeature h2").waitFor();
    const magazinePDF = p.waitForEvent("download");
    await click("Download PDF");
    if ((await magazinePDF).suggestedFilename() !== "Andaaz-Se.pdf")
      throw Error("Magazine export failed");
    await p.keyboard.press("Escape");
    await field("Search recipes").fill("");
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
    await click("Adjust sugar");
    await p
      .getByRole("dialog")
      .getByLabel("Quantity", { exact: true })
      .fill("80");
    await p.getByRole("dialog").getByLabel("Unit", { exact: true }).fill("g");
    await click("Apply ingredient");
    await p.getByText("80 g", { exact: true }).first().waitFor();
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
          if (window.rejectSpeech) {
            setTimeout(
              () =>
                this.emit({ type: "error", code: "CredentialsProviderError" }),
              0,
            );
            return;
          }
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
    await p.evaluate(() => {
      window.rejectSpeech = true;
    });
    await field("I agree to record").check();
    await click("Start Recording");
    await p.getByText("Recording audio only", { exact: true }).waitFor();
    await p.getByText(/Cloud speech is unavailable/).waitFor();
    await click("End Recording");
    await field("Language").waitFor();
    await p.getByText(/Cloud speech is unavailable/).waitFor();
    await p.evaluate(() => {
      window.rejectSpeech = false;
    });
    console.log("Expired cloud login message and return to recording passed");
    await field("Save my original audio").check();
    await field("Language").selectOption("en-IN");
    await field("I agree to record").check();
    await click("Start Recording");
    await p.getByText("1 kg", { exact: true }).first().waitFor();
    await click("End Recording");
    await p.getByRole("button", { name: "Edit Recipe", exact: true }).waitFor();
    await p
      .locator(".directions li")
      .filter({ hasText: /until.*(soft|tender)/i })
      .first()
      .waitFor();
    await click("Adjust carrots");
    await p
      .getByRole("dialog")
      .getByLabel("Quantity", { exact: true })
      .fill("2");
    await p.getByRole("dialog").getByLabel("Unit", { exact: true }).fill("kg");
    await click("Apply ingredient");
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
