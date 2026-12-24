const PATIENCE = 6000

export function connect({ ready, broken }) {
  let worker, asked, waiting, timer
  let count = 0

  const send = (request) => {
    asked = request
    clearTimeout(timer)
    timer = setTimeout(giveUp, PATIENCE)
    worker.postMessage({ id: request.id, runs: request.runs })
  }

  const next = () => {
    const request = waiting
    waiting = undefined
    asked = undefined
    clearTimeout(timer)
    if (request) send(request)
  }

  const open = () => {
    worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" })
    worker.addEventListener("error", () => broken())
    worker.addEventListener("message", ({ data }) => {
      if (data.ready) return ready()
      if (data.id !== asked?.id) return
      const { answer } = asked
      next()
      answer(data.answers)
    })
  }

  const giveUp = () => {
    const { answer, runs } = asked
    worker.terminate()
    open()
    next()
    answer(runs.map(() => ({ error: `Stopped after ${PATIENCE / 1000} seconds. Try a shorter time.` })))
  }

  open()
  return {
    ask(runs, answer) {
      const request = { id: ++count, runs, answer }
      if (asked) waiting = request
      else send(request)
    },
  }
}
