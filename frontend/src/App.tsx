import { useState, useEffect } from "react";

interface PredictionResponse {
  predicted_pm25: number;
}

interface DayData {
  date: string;
  day: string;
  value: number;
}

export default function App() {
  const [daysData, setDaysData] = useState<DayData[]>([]);
  const [prediction, setPrediction] = useState<number | null>(null);
  const [aqiLevel, setAqiLevel] = useState<string>("");
  const [loading, setLoading] = useState(false);

  // Generate last 7 days automatically
  useEffect(() => {
    const today = new Date();
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(today.getDate() - (6 - i)); // oldest first
      return {
        date: d.toISOString().split("T")[0], // YYYY-MM-DD
        day: d.toLocaleDateString("en-US", { weekday: "short" }), // e.g., Mon, Tue
        value: 0,
      };
    });
    setDaysData(last7Days);
  }, []);

  // Handle input change
  const handleChange = (index: number, value: string) => {
    const updated = [...daysData];
    updated[index].value = parseFloat(value) || 0;
    setDaysData(updated);
  };

  // AQI color category
  const getAqiCategory = (value: number) => {
    if (value <= 50) return { text: "Good 🌿", color: "text-green-600" };
    if (value <= 100) return { text: "Moderate 🌤️", color: "text-yellow-600" };
    if (value <= 200) return { text: "Unhealthy (Sensitive) 😷", color: "text-orange-600" };
    if (value <= 300) return { text: "Unhealthy 🚫", color: "text-red-600" };
    if (value <= 400) return { text: "Very Unhealthy ☠️", color: "text-purple-600" };
    return { text: "Hazardous 💀", color: "text-rose-700" };
  };

  // Send data to FastAPI
  const handlePredict = async () => {
    setLoading(true);
    try {
      const pm25Values = daysData.map((d) => d.value);

      const res = await fetch("http://127.0.0.1:8000/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pm25: pm25Values }),
      });

      const data: PredictionResponse = await res.json();
      const value = Number(data.predicted_pm25.toFixed(1));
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

      {/* Input grid with date and day */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mb-6">
        {daysData.map((d, i) => (
          <div
            key={i}
            className="flex flex-col items-center bg-white rounded shadow p-3"
          >
            <p className="text-sm font-medium text-gray-700">
              {d.day} <span className="text-gray-500 text-xs">({d.date})</span>
            </p>
            <input
              type="number"
              className="w-20 border border-gray-300 rounded p-2 text-center mt-1 focus:ring-2 focus:ring-blue-400"
              value={d.value || ""}
              onChange={(e) => handleChange(i, e.target.value)}
              placeholder="PM₂.₅"
            />
          </div>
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
