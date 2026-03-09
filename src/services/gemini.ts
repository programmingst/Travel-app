// Gemini service for travel recommendations and itineraries
import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;

export interface GroundingChunk {
  maps?: {
    uri: string;
    title: string;
  };
}

export interface GeminiResponse {
  text: string;
  groundingChunks: GroundingChunk[];
  imageUrl?: string;
}

export interface TravelFilters {
  cuisine?: string;
  priceRange?: string;
  activityType?: string;
}

export async function getTravelRecommendations(
  query: string,
  location?: { latitude: number; longitude: number },
  filters?: TravelFilters
): Promise<GeminiResponse> {
  if (!apiKey) {
    throw new Error("Gemini API key is missing");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  let enhancedQuery = query;
  if (filters) {
    const filterParts = [];
    if (filters.cuisine) filterParts.push(`cuisine: ${filters.cuisine}`);
    if (filters.priceRange) filterParts.push(`price range: ${filters.priceRange}`);
    if (filters.activityType) filterParts.push(`activity type: ${filters.activityType}`);
    
    if (filterParts.length > 0) {
      enhancedQuery = `${query} (Filters: ${filterParts.join(", ")})`;
    }
  }
  
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: enhancedQuery,
    config: {
      tools: [{ googleMaps: {} }],
      toolConfig: {
        retrievalConfig: {
          latLng: location ? {
            latitude: location.latitude,
            longitude: location.longitude
          } : undefined
        }
      }
    },
  });

  const text = response.text || "No recommendations found.";
  const groundingChunks = (response.candidates?.[0]?.groundingMetadata?.groundingChunks as GroundingChunk[]) || [];

  return {
    text,
    groundingChunks
  };
}

export interface ItineraryParams {
  destination: string;
  startDate: string;
  endDate: string;
  interests: string[];
}

export async function generateItinerary(
  params: ItineraryParams,
  location?: { latitude: number; longitude: number }
): Promise<GeminiResponse> {
  if (!apiKey) {
    throw new Error("Gemini API key is missing");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  const prompt = `Generate a personalized travel itinerary for ${params.destination} from ${params.startDate} to ${params.endDate}. 
  The user is interested in: ${params.interests.join(", ")}.
  Please break down the itinerary day by day. 
  Include a mix of popular attractions, local experiences, and free time. 
  Provide specific recommendations for places to eat and stay if relevant.
  Use Google Maps to find the best locations.`;
  
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt,
    config: {
      tools: [{ googleMaps: {} }],
      toolConfig: {
        retrievalConfig: {
          latLng: location ? {
            latitude: location.latitude,
            longitude: location.longitude
          } : undefined
        }
      }
    },
  });

  const text = response.text || "No itinerary generated.";
  const groundingChunks = (response.candidates?.[0]?.groundingMetadata?.groundingChunks as GroundingChunk[]) || [];

  return {
    text,
    groundingChunks
  };
}

export async function generateTravelImage(prompt: string): Promise<string | undefined> {
  if (!apiKey) {
    throw new Error("Gemini API key is missing");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          {
            text: `A high-quality, professional travel photography of ${prompt}. Cinematic lighting, vibrant colors, 4k resolution, wide angle.`,
          },
        ],
      },
      config: {
        imageConfig: {
          aspectRatio: "16:9",
        },
      },
    });

    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
  } catch (error) {
    console.error("Error generating image:", error);
  }
  return undefined;
}

export async function identifyLandmark(imageBase64: string, mimeType: string): Promise<string> {
  if (!apiKey) {
    throw new Error("Gemini API key is missing");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: {
      parts: [
        { inlineData: { data: imageBase64, mimeType } },
        { text: "Identify this landmark in India and provide a brief history, interesting facts, and tips for visitors." }
      ]
    }
  });

  return response.text || "Could not identify the landmark.";
}

export async function getChatResponse(message: string, history: { role: 'user' | 'model', parts: { text: string }[] }[]): Promise<string> {
  if (!apiKey) {
    throw new Error("Gemini API key is missing");
  }

  const ai = new GoogleGenAI({ apiKey });
  const chat = ai.chats.create({
    model: "gemini-3-flash-preview",
    config: {
      systemInstruction: "You are Vagabond, a premium travel assistant for India. You are knowledgeable, helpful, and have a sophisticated tone. Provide concise but insightful travel advice.",
    },
  });

  const response = await chat.sendMessage({ message });
  return response.text || "I'm sorry, I couldn't process that request.";
}

export async function generatePackingList(destination: string, duration: number, month: string): Promise<string> {
  if (!apiKey) {
    throw new Error("Gemini API key is missing");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  const prompt = `Generate a comprehensive packing list for a ${duration}-day trip to ${destination} during the month of ${month}. 
  Consider the typical weather in India during this time. 
  Categorize the list into: Clothing, Toiletries, Electronics, Documents, and Miscellaneous.`;
  
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
  });

  return response.text || "Could not generate a packing list.";
}
