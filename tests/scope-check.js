"use strict";

(async () => {
  const get = id => document.getElementById(id);
  const all = selector => [...document.querySelectorAll(selector)];
  const click = id => { get(id).focus(); get(id).click(); };
  const key = (key,shiftKey=false) => document.body.dispatchEvent(new KeyboardEvent("keydown",{key,shiftKey,bubbles:true}));
  const choose = index => {
    if (get("picker").clientWidth > 0) {
      get("picker").value = String(index);
      get("picker").dispatchEvent(new Event("change"));
    } else get("studies").children[index].click();
  };
  const enter = (field,text) => {
    get(field).value = text;
    get(field).dispatchEvent(new Event("change"));
  };
  const result = {checks:0,errors:[]};
  const expect = (ok,what) => {
    result.checks++;
    if (!ok) result.errors.push(what);
  };
  window.addEventListener("error", event => result.errors.push(event.message));
  try {
    const data = JSON.parse(get("data").textContent);
    expect(document.title === data.title && data.studies.length === 16,"session");
    expect(get("picker").length === 16 && all("#studies button svg path").length === 16,"studies");
    expect(!all("script[src],link,iframe,object").length,"external resources");
    const rows = () => all("#readings tbody tr");
    for (const [i,study] of data.studies.entries()) {
      choose(i);
      expect(get("study-title").textContent === study.title && get("note").textContent === study.note,study.key);
      expect(get("studies").children[i].getAttribute("aria-current") === "true",study.key + " current");
      expect(get("picker").value === String(i),study.key + " picker");
      const selected = get("studies").children[i].getBoundingClientRect();
      expect(selected.bottom <= innerHeight + 1 && selected.top >= -1,study.key + " visible in navigation");
      const views = new Set(study.runs[0].channels.map(c => c.view + "/" + c.signal.unit));
      expect(all("#views button").length === views.size + Number(Boolean(study.measured)),study.key + " views");
      for (const button of all("#views button")) {
        button.click();
        const name = study.key + " " + button.textContent;
        const legend = all("#legend button");
        expect(legend.length > 0 && rows().length === legend.length,name + " readings");
        expect(get("plot-title").textContent.includes(study.title),name + " title");
        expect(all("#plot path").some(p => p.getAttribute("d")?.length > 15),name + " plot");
        expect(!/NaN|Infinity|undefined/.test(get("plot").outerHTML + get("readings").textContent),name + " numbers");
        expect(document.documentElement.scrollWidth <= innerWidth,name + " overflow");
        expect(all("#plot text").every(t => t.getBBox().x >= -1),name + " clipped label");
        expect(["position-a","position-b"].every(id => get(id).clientWidth >= 64 && get(id).value),name + " input width");
        click("read-stats");
        expect(get("measurement-note").textContent === "Full record" && rows()[0].children.length === (button.textContent === "Residuals" ? 6 : study.kind === "tran" ? 7 : 5),name + " stats");
        click("read-cursors");
        expect(rows()[0].children.length === 4,name + " delta");
        if (legend.length > 1) {
          legend[0].click();
          expect(rows().length === legend.length - 1,name + " hide");
          legend[0].click();
          expect(rows().length === legend.length,name + " restore");
        }
      }
      click("circuit");
      expect(get("source-dialog").open && get("deck").textContent === study.source.trimEnd(),study.key + " circuit");
      expect(all("#settings dd").length === study.runs.length + Number(Boolean(study.measured)) && get("analysis").textContent === study.analysis,study.key + " recipe");
      get("source-dialog").close();
    }

    choose(0);
    const origin = get("position-a").value;
    enter("position-a","1 kHz");
    expect(!get("position-a").validity.valid,"wrong cursor unit");
    enter("position-a","2.007 ms");
    expect(get("position-a").value === "2.007 ms" && get("position-a").validity.valid,"cursor engineering notation");
    click("snap");
    expect(get("position-a").value === "2.008 ms","snap to nearest recorded sample " + get("position-a").value);
    key("b");
    key("ArrowLeft",true);
    expect(get("position-b").value === "2.652 ms","cursor keyboard step");
    click("between");
    expect(!get("fit").disabled,"zoom to cursors");
    click("fit");
    click("snap");
    click("reset");
    expect(get("position-a").value === origin && get("fit").disabled,"reset " + get("position-a").value);
    const stage = get("stage"), box = stage.getBoundingClientRect();
    stage.setPointerCapture = () => {};
    const pointer = (kind,position,shift=false) => stage.dispatchEvent(new PointerEvent(kind, {
      pointerId:41, pointerType:"mouse", button:0, isPrimary:true, shiftKey:shift,
      clientX:box.left+position*box.width, clientY:box.top+box.height/2,
    }));
    pointer("pointermove",.5);
    expect(!get("tooltip").hidden,"point readout");
    pointer("pointerdown",.4);
    pointer("pointermove",.68);
    pointer("pointerup",.68);
    expect(!get("fit").disabled && !stage.dataset.action,"select range");
    const zoomed = get("plot").textContent;
    pointer("pointerdown",.68,true);
    pointer("pointermove",.48,true);
    pointer("pointerup",.48,true);
    expect(get("plot").textContent !== zoomed && !get("fit").disabled,"pan");
    key("0");
    expect(get("fit").disabled,"fit shortcut");
    key("]");
    expect(get("study-title").textContent === data.studies[1].title,"next study");
    key("[");
    expect(get("study-title").textContent === data.studies[0].title,"previous study");
    key("?");
    expect(get("help-dialog").open,"help");
    get("help-dialog").close();

    const captures = new Map(), blobs = new Map();
    URL.createObjectURL = blob => { const url = "blob:null/" + blobs.size; blobs.set(url,blob); return url; };
    HTMLAnchorElement.prototype.click = function() { captures.set(this.download,blobs.get(this.href)); };
    choose(6);
    expect(get("snap").checked && get("snap").disabled && get("sample-count").textContent.includes("49 of 257"),"harmonics viewport");
    click("fit");
    expect(!get("sample-count").textContent.includes(" of "),"fit all bins");
    click("reset");
    all("#legend button")[1].click();
    for (const id of ["csv","svg","raw"]) click(id);
    const csv = (await captures.get("harmonics.csv").text()).trim().split(/\r?\n/);
    const bins = data.studies[6].runs;
    expect(csv.length === 50 && csv.at(-1).split(",")[0] === "12000","range export");
    expect(csv[5] === [1000,bins[0].channels[0].values[4],bins[2].channels[0].values[4]].join(","),"visible samples");
    const xml = new DOMParser().parseFromString(await captures.get("harmonics.svg").text(),"image/svg+xml");
    expect(!xml.querySelector("parsererror") && xml.querySelectorAll("path").length >= 2,"SVG serialization");
    expect(xml.documentElement.width.baseVal.value >= 900,"full width export");
    expect(xml.documentElement.textContent.includes("1.8 V") && !xml.documentElement.textContent.includes("750 mV"),"SVG visible traces");
    expect(JSON.stringify(JSON.parse(await captures.get("session.json").text())) === JSON.stringify(data),"raw export");

    choose(11);
    const measurements = data.studies[11].measured;
    expect(get("snap").checked && get("snap").disabled,"snap to recorded grid");
    expect(all("#plot [data-points]").length === 1 && all("#plot [data-uncertainty]").length === 1,"measurement overlay");
    expect(rows().at(-1).cells[1].textContent === "0.6724","recorded cursor value");
    key("ArrowRight");
    expect(rows().at(-1).cells[1].textContent === "0.561","advance one reading");
    all("#views button").at(-1).click();
    expect(all("#plot [data-points]").length === 2,"paired errors");
    click("read-stats");
    expect(rows()[1].cells[2].textContent === "0.00070421","residual RMS");
    click("read-cursors");
    all("#legend button")[0].click();
    click("csv");
    const errorCSV = (await captures.get("filterfit.csv").text()).trim().split(/\r?\n/);
    expect(errorCSV.length === 12 && errorCSV[0].includes("sigma") && !errorCSV[0].includes("100 nF"),"uncertainty export");
    expect(errorCSV[6] === [1640,measurements.residuals[1].errors[5],.001].join(","),"residual export");

    choose(12);
    expect(get("read-sources").hidden && all("#views button")[0].textContent === "Magnitude","impedance default");
    choose(13);
    expect(!get("read-sources").hidden && all("#views button").length === 5,"noise controls");
    click("read-sources");
    expect(rows().length === 3 && rows()[0].cells[0].textContent === "rfthermal","source ranking");
    expect(rows()[0].cells[1].textContent.includes("µV") && all(".noise-share").length === 9,"source budget");
    all("#legend button")[1].click();
    expect(all(".noise-share").length === 6 && !get("readings").tHead.textContent.includes("47 kΩ"),"visible budgets");
    click("read-cursors");
    all("#views button").at(-1).click();
    expect(rows()[0].cells[2].textContent.includes("pA"),"current-referred integral");
    expect(document.documentElement.scrollWidth <= innerWidth,"budget overflow");

    choose(14);
    expect(!get("read-limits").hidden && get("read-sources").hidden,"filter selection controls");
    click("read-limits");
    expect(rows().length === 3 && all(".limit-status.miss").length === 0,"exact target statuses");
    expect(get("measurement-note").textContent === "4 of 35 combinations pass","filter shortlist");
    expect(get("choice").textContent.includes("47 nF") && rows()[1].cells[4].textContent === "PassLimiting","filter selection");
    await new Promise(done => setTimeout(done,200));
    expect(location.hash.includes("limits=1") && location.hash.startsWith("#stocked?"),"limits bookmark " + location.hash);
    all("#views button")[1].click();
    all(".limit-name button")[0].click();
    expect(get("position-a").value === "200 Hz" && get("read-cursors").getAttribute("aria-pressed") === "true","visit target");
    expect(all("#views button")[0].getAttribute("aria-pressed") === "true" && get("choice").hidden,"restore gain view");
    click("circuit");
    expect(get("brief-name").textContent === "lowpass.design" && get("brief-text").textContent.includes("E12"),"inspect brief");
    get("source-dialog").close();
    choose(15);
    click("read-limits");
    expect(get("measurement-note").textContent === "11 of 99 combinations pass","divider shortlist");
    expect(!all(".limit-name button").length && rows()[0].cells[1].textContent.includes("1.64918"),"DC targets");
    const limits = get("readings").parentElement;
    expect(limits.scrollWidth <= limits.clientWidth && document.documentElement.scrollWidth <= innerWidth,"limits overflow");
    choose(0);
    expect(get("read-limits").hidden && get("choice").hidden,"clear selection");
    click("circuit");
    expect(get("brief").hidden && !get("brief-text").textContent,"clear design input");
    get("source-dialog").close();
  } catch (error) {
    result.errors.push(error.message + " " + error.stack);
  }
  const summary = document.createElement("pre");
  summary.id = "test-results";
  summary.textContent = JSON.stringify(result);
  document.body.replaceChildren(summary);
})();
