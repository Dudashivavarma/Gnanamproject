import React, { useRef, useState } from "react";

export default function SearchBar({ onSearch }) {
  const [term, setTerm] = useState("");
  const [listening, setListening] = useState(false);
  const fileRef = useRef(null);

  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  let recognition;

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.lang = "te-IN"; // Telugu (change to en-IN if needed)
    recognition.continuous = false;
  }

  const startListening = () => {
    if (!recognition) {
      alert("Speech Recognition not supported");
      return;
    }

    setListening(true);
    recognition.start();

    recognition.onresult = (event) => {
      const text = event.results[0][0].transcript;
      setTerm(text);
      onSearch(text);
    };

    recognition.onend = () => {
      setListening(false);
    };
  };

  return (
    <>
      {/* Search Bar */}
      <form className="container" onSubmit={(e) => e.preventDefault()}>
        <input
          type="text"
          placeholder="ప్రశ్న అడగండి..."
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />

        {/* Mic */}
        <button
          type="button"
          className="icon-btn"
          onClick={startListening}
        >
          🎙️
        </button>

        {/* File Upload */}
        <button
          type="button"
          className="icon-btn"
          onClick={() => fileRef.current.click()}
        >
          📁
        </button>

        <input type="file" ref={fileRef} className="hidden-file" />
      </form>

      {/* 🎙️ Listening Overlay */}
      {listening && (
        <div className="listening-overlay">
          <div className="mic-box">
            <div className="mic-icon">🎙️</div>
            <p>వినుతున్నాను...</p>
          </div>
        </div>
      )}
    </>
  );
}

