export function EstimateSpeedVideo() {
  return (
    <section id="estimate-video" className="mx-auto max-w-6xl scroll-mt-8 px-6 py-12">
      <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6 shadow-2xl sm:p-8">
        <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
          30-second walkthrough
        </p>

        <h2 className="mt-3 text-2xl font-bold text-white sm:text-3xl">
          See Scope Iron Pro take a job from estimate to payment
        </h2>

        <p className="mt-3 max-w-3xl text-slate-400">
          Choose a job, size it, price it, get it signed, send the draw and record the payment. The job and client are samples; the math is the real estimator.
        </p>

        <div className="mt-7 overflow-hidden rounded-2xl border border-slate-700 bg-black shadow-xl">
          <video
            className="aspect-video w-full bg-black object-contain"
            controls
            preload="metadata"
            playsInline
            poster="/scopeiron-walkthrough-poster.jpg"
          >
            <source src="/scopeiron-walkthrough-30s.mp4" type="video/mp4" />
            Your browser does not support HTML5 video.
          </video>
        </div>
      </div>
    </section>
  );
}
