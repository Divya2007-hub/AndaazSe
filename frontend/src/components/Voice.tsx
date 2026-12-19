import { useState, useEffect } from "react";
import { Headphones } from "lucide-react";
import { api } from "../services/api";
export function CircleVoice({
  circle,
  id,
  clips,
}: {
  circle: string;
  id: string;
  clips?: number[];
}) {
  return (
    <>
      {clips?.map((n, i) => (
        <label className="sharedVoice" key={n}>
          <Headphones size={18} />
          Cook’s voice {i + 1}
          <audio
            controls
            preload="none"
            src={"/api/library/circles/" + circle + "/voice/" + id + "/" + n}
          />
        </label>
      ))}
    </>
  );
}
export function Voice({ id }: { id: string }) {
  const [clips, set] = useState<string[]>(),
    [url, play] = useState(""),
    [error, fail] = useState("");
  const base = "/sessions/" + id;
  useEffect(() => {
    let live = true;
    api<{ recordings: string[] }>(base + "/cloud")
      .then((d) => {
        if (live) set(d.recordings);
      })
      .catch(() => fail("Couldn’t check recordings."));
    function removed(event: Event) {
      const clip = (event as CustomEvent<{ session: string; id: string }>)
        .detail;
      if (clip.session !== id) return;
      live = false;
      set((current) => current?.filter((key) => key !== clip.id));
      play((current) =>
        current === "/api" + base + "/private/" + clip.id + "/audio"
          ? ""
          : current,
      );
      fail("");
    }
    window.addEventListener("recording-deleted", removed);
    return () => {
      window.removeEventListener("recording-deleted", removed);
      live = false;
    };
  }, [base, id]);
  function listen(key: string) {
    fail("");
    play("/api" + base + "/private/" + key + "/audio");
  }
  if (!clips?.length && !error) return null;
  return (
    <div className="zAudio">
      {clips?.map((key, i) => (
        <button key={key} onClick={() => listen(key)}>
          <Headphones size={18} />
          Cook’s voice {clips.length > 1 ? i + 1 : ""}
        </button>
      ))}
      {url && (
        <audio
          controls
          autoPlay
          src={url}
          onError={() => fail("Playback failed. Reopen the recording.")}
        />
      )}{" "}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
