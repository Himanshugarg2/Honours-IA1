import { useState } from "react";

interface PredictionResponse {
  predicted_pm25: number;
}

export default function App() {
  const [pm25Values, setPm25Values] = useState<number[]>(Array(7).fill(0));
  const [prediction, setPrediction] = useState<number | null>(null);
  const [aqiLevel, setAqiLevel] = useState<string>("");
  const [loading, setLoading] = useState(false);

  // Handle input changes for 7-day PM2.5 values
  const handleChange = (index: number, value: string) => {
    const newVals = [...pm25Values];
    newVals[index] = parseFloat(value) || 0;
    setPm25Values(newVals);
  };

  // Determine AQI category color and text
  const getAqiCategory = (value: number) => {
    if (value <= 50) return { text: "Good 🌿", color: "text-green-600" };
    if (value <= 100) return { text: "Moderate 🌤️", color: "text-yellow-600" };
    if (value <= 200) return { text: "Unhealthy (Sensitive) 😷", color: "text-orange-600" };
    if (value <= 300) return { text: "Unhealthy 🚫", color: "text-red-600" };
    if (value <= 400) return { text: "Very Unhealthy ☠️", color: "text-purple-600" };
    return { text: "Hazardous 💀", color: "text-rose-700" };
  };

  // Send data to FastAPI backend
  const handlePredict = async () => {
    setLoading(true);
    try {
      const res = await fetch("http://127.0.0.1:8000/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pm25: pm25Values }),
      });

      const data: PredictionResponse = await res.json();
      const value = Number(data.predicted_pm25.toFixed(1)); // ✅ no *500 scaling now

      setPrediction(value);
      const aqi = getAqiCategory(value);
      setAqiLevel(`${aqi.text}`);
    } catch (err) {
      console.error("Prediction error:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 to-blue-100 flex flex-col items-center p-6">
      <h1 className="text-3xl font-bold text-blue-700 mb-6">
        Delhi PM₂.₅ Predictor
      </h1>

      {/* Input grid */}
      <div className="grid grid-cols-3 sm:grid-cols-7 gap-3 mb-6">
        {pm25Values.map((val, i) => (
          <input
            key={i}
            type="number"
            className="w-24 border border-gray-300 rounded p-2 text-center shadow-sm focus:ring-2 focus:ring-blue-400"
            value={val || ""}
            onChange={(e) => handleChange(i, e.target.value)}
            placeholder={`Day ${i + 1}`}
          />
        ))}
      </div>

      {/* Predict button */}
      <button
        onClick={handlePredict}
        disabled={loading}
        className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700 shadow disabled:bg-gray-400"
      >
        {loading ? "Predicting..." : "Predict Next-Day PM₂.₅"}
      </button>

      {/* Result card */}
      {prediction !== null && (
        <div className="mt-8 p-4 bg-white rounded shadow-lg text-center w-72">
          <h2 className="text-lg font-semibold text-blue-600">
            Predicted PM₂.₅
          </h2>
          <p className="text-4xl font-bold text-gray-800 mt-2">
            {prediction.toFixed(1)} µg/m³
          </p>
          <p
            className={`mt-2 text-lg font-semibold ${
              getAqiCategory(prediction).color
            }`}
          >
            {aqiLevel}
          </p>
        </div>
      )}
    </div>
  );
}
