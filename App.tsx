import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calendar,
  History,
  Heart,
  Coffee,
  Sparkles,
  Search, 
  MapPin, 
  Compass, 
  Navigation, 
  Star, 
  Clock, 
  ArrowRight, 
  Loader2, 
  Globe,
  Map as MapIcon,
  ExternalLink,
  ChevronRight,
  Plane,
  Filter,
  Utensils,
  DollarSign,
  Activity,
  X,
  Ticket,
  Tag,
  Info,
  Camera,
  MessageCircle,
  Package,
  Send,
  Upload
} from 'lucide-react';
import Markdown from 'react-markdown';
import { cn } from './lib/utils';
import { 
  getTravelRecommendations, 
  GeminiResponse, 
  GroundingChunk, 
  TravelFilters, 
  generateItinerary, 
  ItineraryParams, 
  generateTravelImage,
  identifyLandmark,
  getChatResponse,
  generatePackingList
} from './services/gemini';
import { useAuth } from './context/AuthContext';
import { AuthModal } from './components/AuthModal';
import { ProfileSection } from './components/ProfileSection';
import { User, Bookmark as BookmarkIcon, Save } from 'lucide-react';

export default function App() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GeminiResponse | null>(null);
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [mode, setMode] = useState<'search' | 'itinerary'>('search');
  const { user } = useAuth();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  
  const [filters, setFilters] = useState<TravelFilters>({
    cuisine: '',
    priceRange: '',
    activityType: ''
  });

  const [itineraryParams, setItineraryParams] = useState<ItineraryParams>({
    destination: '',
    startDate: '',
    endDate: '',
    interests: []
  });

  const [selectedMap, setSelectedMap] = useState<{ title: string; uri: string } | null>(null);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [selectedPackage, setSelectedPackage] = useState<string | null>(null);
  const [bookingDate, setBookingDate] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  // New AI Features State
  const [showChat, setShowChat] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'model', text: string }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  
  const [showLandmarkScanner, setShowLandmarkScanner] = useState(false);
  const [landmarkImage, setLandmarkImage] = useState<string | null>(null);
  const [landmarkResult, setLandmarkResult] = useState<string | null>(null);
  const [landmarkLoading, setLandmarkLoading] = useState(false);

  const [showPackingList, setShowPackingList] = useState(false);
  const [packingParams, setPackingParams] = useState({ destination: '', duration: 3, month: 'January' });
  const [packingResult, setPackingResult] = useState<string | null>(null);
  const [packingLoading, setPackingLoading] = useState(false);

  useEffect(() => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          });
        },
        (err) => {
          console.warn("Geolocation permission denied or error:", err);
        }
      );
    }
  }, []);

  const handleSearch = async (e?: React.FormEvent, presetQuery?: string) => {
    e?.preventDefault();
    
    if (mode === 'search') {
      const finalQuery = presetQuery || query;
      if (!finalQuery.trim()) return;

      setLoading(true);
      setError(null);
      try {
        const response = await getTravelRecommendations(finalQuery, location || undefined, filters);
        const imageUrl = await generateTravelImage(finalQuery);
        setResult({ ...response, imageUrl });
        
        // Save to history if logged in
        if (user) {
          fetch('/api/profile/history', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: finalQuery, result_text: response.text })
          }).catch(console.error);
        }

        setTimeout(() => {
          scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 100);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to get recommendations");
      } finally {
        setLoading(false);
      }
    } else {
      if (!itineraryParams.destination || !itineraryParams.startDate || !itineraryParams.endDate) {
        setError("Please fill in all required fields for the itinerary.");
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const response = await generateItinerary(itineraryParams, location || undefined);
        const imageUrl = await generateTravelImage(itineraryParams.destination);
        setResult({ ...response, imageUrl });

        // Save to history if logged in
        if (user) {
          fetch('/api/profile/history', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: `Itinerary for ${itineraryParams.destination}`, result_text: response.text })
          }).catch(console.error);
        }

        setTimeout(() => {
          scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 100);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to generate itinerary");
      } finally {
        setLoading(false);
      }
    }
  };

  const toggleInterest = (interest: string) => {
    setItineraryParams(prev => ({
      ...prev,
      interests: prev.interests.includes(interest)
        ? prev.interests.filter(i => i !== interest)
        : [...prev.interests, interest]
    }));
  };

  const openMap = (e: React.MouseEvent, title: string, uri: string) => {
    e.preventDefault();
    setSelectedMap({ title, uri });
  };

  const updateFilter = (key: keyof TravelFilters, value: string) => {
    setFilters(prev => ({ ...prev, [key]: prev[key] === value ? '' : value }));
  };

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || chatLoading) return;

    const userMessage = { role: 'user' as const, text: chatInput };
    setChatMessages(prev => [...prev, userMessage]);
    setChatInput('');
    setChatLoading(true);

    try {
      const history = chatMessages.map(m => ({ role: m.role, parts: [{ text: m.text }] }));
      const response = await getChatResponse(chatInput, history);
      setChatMessages(prev => [...prev, { role: 'model', text: response }]);
    } catch (err) {
      console.error(err);
    } finally {
      setChatLoading(false);
    }
  };

  const handleLandmarkScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      setLandmarkImage(base64);
      setLandmarkLoading(true);
      setLandmarkResult(null);
      
      try {
        const base64Data = base64.split(',')[1];
        const result = await identifyLandmark(base64Data, file.type);
        setLandmarkResult(result);
      } catch (err) {
        setLandmarkResult("Failed to identify landmark. Please try again.");
      } finally {
        setLandmarkLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePackingList = async () => {
    if (!packingParams.destination) return;
    setPackingLoading(true);
    setPackingResult(null);
    try {
      const result = await generatePackingList(packingParams.destination, packingParams.duration, packingParams.month);
      setPackingResult(result);
    } catch (err) {
      setPackingResult("Failed to generate packing list.");
    } finally {
      setPackingLoading(false);
    }
  };

  const cuisines = ["North Indian", "South Indian", "Mughlai", "Street Food", "Coastal", "Bengali"];
  const priceRanges = ["₹", "₹₹", "₹₹₹", "₹₹₹₹"];
  const activityTypes = ["Spiritual", "Heritage", "Wildlife", "Adventure", "Festivals", "Shopping"];

  const tourPackages = [
    {
      id: 'golden-triangle',
      name: 'Golden Triangle Heritage',
      duration: '6 Days',
      price: '₹45,000',
      description: 'Explore Delhi, Agra, and Jaipur in this classic heritage tour.',
      image: 'https://images.unsplash.com/photo-1524492707947-2f85a645694b?q=80&w=2070&auto=format&fit=crop'
    },
    {
      id: 'kerala-backwaters',
      name: 'Kerala Backwaters & Hills',
      duration: '7 Days',
      price: '₹52,000',
      description: 'Serene houseboats in Alleppey and tea plantations in Munnar.',
      image: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=2070&auto=format&fit=crop'
    },
    {
      id: 'spiritual-varanasi',
      name: 'Spiritual Varanasi & Ganges',
      duration: '4 Days',
      price: '₹28,000',
      description: 'Experience the ancient rituals and spiritual energy of the holy city.',
      image: 'https://images.unsplash.com/photo-1561361513-2d000a50f0dc?q=80&w=2076&auto=format&fit=crop'
    }
  ];

  const presets = [
    { label: "Best street food in Delhi", icon: <Star className="w-4 h-4" /> },
    { label: "Palaces in Jaipur", icon: <Compass className="w-4 h-4" /> },
    { label: "Backwaters of Kerala", icon: <Globe className="w-4 h-4" /> },
    { label: "Spiritual sites in Varanasi", icon: <Plane className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Booking Modal */}
      <AnimatePresence>
        {showBookingModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 md:p-8 bg-black/90 backdrop-blur-md"
            onClick={() => setShowBookingModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 30 }}
              className="bg-[#0a0a0a] border border-white/10 w-full max-w-4xl max-h-[90vh] rounded-[2.5rem] overflow-hidden flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-8 border-b border-white/5 flex items-center justify-between bg-black/50">
                <div className="flex items-center gap-4">
                  <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-400">
                    <Ticket className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-serif italic text-2xl">Book Your Experience</h3>
                    <p className="text-xs text-white/40 uppercase tracking-widest mt-1">Select a package and dates</p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowBookingModal(false)}
                  className="p-3 rounded-full hover:bg-white/5 text-white/40 hover:text-white transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-8 space-y-10 custom-scrollbar">
                {/* Package Selection */}
                <div className="space-y-6">
                  <div className="flex items-center gap-3 text-emerald-400">
                    <Tag className="w-4 h-4" />
                    <span className="text-xs uppercase tracking-widest font-bold">Select a Package</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {tourPackages.map((pkg) => (
                      <button
                        key={pkg.id}
                        onClick={() => setSelectedPackage(pkg.id)}
                        className={cn(
                          "group relative flex flex-col text-left rounded-3xl overflow-hidden border transition-all duration-500",
                          selectedPackage === pkg.id 
                            ? "border-emerald-500 bg-emerald-500/5 ring-1 ring-emerald-500" 
                            : "border-white/10 bg-white/5 hover:border-white/30"
                        )}
                      >
                        <div className="h-32 w-full overflow-hidden">
                          <img 
                            src={pkg.image} 
                            alt={pkg.name} 
                            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        <div className="p-5 space-y-2">
                          <div className="flex justify-between items-start">
                            <h4 className="font-medium text-white group-hover:text-emerald-400 transition-colors">{pkg.name}</h4>
                            <span className="text-[10px] bg-white/10 px-2 py-1 rounded-md text-white/60">{pkg.duration}</span>
                          </div>
                          <p className="text-xs text-white/40 line-clamp-2 leading-relaxed">{pkg.description}</p>
                          <div className="pt-2 flex items-center justify-between">
                            <span className="text-emerald-400 font-bold">{pkg.price}</span>
                            {selectedPackage === pkg.id && (
                              <div className="w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center">
                                <Sparkles className="w-3 h-3 text-black" />
                              </div>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Date Selection */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                  <div className="space-y-6">
                    <div className="flex items-center gap-3 text-emerald-400">
                      <Calendar className="w-4 h-4" />
                      <span className="text-xs uppercase tracking-widest font-bold">Preferred Date</span>
                    </div>
                    <div className="relative">
                      <Calendar className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-emerald-400" />
                      <input 
                        type="date" 
                        value={bookingDate}
                        onChange={(e) => setBookingDate(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl py-4 pl-14 pr-6 text-white focus:border-emerald-500/50 focus:ring-0 transition-all [color-scheme:dark]"
                      />
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div className="flex items-center gap-3 text-emerald-400">
                      <Info className="w-4 h-4" />
                      <span className="text-xs uppercase tracking-widest font-bold">Booking Details</span>
                    </div>
                    <div className="bg-white/5 border border-white/10 rounded-3xl p-6 space-y-4">
                      <div className="flex justify-between text-sm">
                        <span className="text-white/40">Selected Package</span>
                        <span className="text-white font-medium">
                          {tourPackages.find(p => p.id === selectedPackage)?.name || 'None'}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-white/40">Tour Price</span>
                        <span className="text-emerald-400 font-bold">
                          {tourPackages.find(p => p.id === selectedPackage)?.price || '₹0'}
                        </span>
                      </div>
                      <div className="h-px bg-white/5" />
                      <div className="flex justify-between text-sm">
                        <span className="text-white/40">Taxes & Fees</span>
                        <span className="text-white/60">Included</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-8 border-t border-white/5 bg-black/50">
                <button 
                  disabled={!selectedPackage || !bookingDate}
                  onClick={() => {
                    alert('Booking request sent! Our concierge will contact you shortly.');
                    setShowBookingModal(false);
                  }}
                  className="w-full bg-emerald-500 text-black py-5 rounded-2xl font-bold uppercase tracking-widest text-sm hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-3"
                >
                  <ArrowRight className="w-5 h-5" />
                  Confirm Booking Request
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Map Modal */}
      <AnimatePresence>
        {selectedMap && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-8 bg-black/80 backdrop-blur-sm"
            onClick={() => setSelectedMap(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="bg-[#111] border border-white/10 w-full max-w-5xl h-[80vh] rounded-3xl overflow-hidden flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6 border-b border-white/10 flex items-center justify-between bg-black/50 backdrop-blur-md">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-serif italic text-xl">{selectedMap.title}</h3>
                    <p className="text-xs text-white/40 uppercase tracking-widest">Interactive Map View</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a 
                    href={selectedMap.uri} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="p-2 rounded-full hover:bg-white/10 text-white/40 hover:text-white transition-colors"
                    title="Open in Google Maps"
                  >
                    <ExternalLink className="w-5 h-5" />
                  </a>
                  <button 
                    onClick={() => setSelectedMap(null)}
                    className="p-2 rounded-full hover:bg-white/10 text-white/40 hover:text-white transition-colors"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>
              </div>
              <div className="flex-1 bg-[#0a0a0a] relative">
                <iframe
                  title={selectedMap.title}
                  width="100%"
                  height="100%"
                  style={{ border: 0 }}
                  loading="lazy"
                  allowFullScreen
                  referrerPolicy="no-referrer-when-downgrade"
                  src={`https://maps.google.com/maps?q=${encodeURIComponent(selectedMap.title)}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hero Section */}
      <section className="relative h-screen flex flex-col items-center justify-center px-6 overflow-hidden">
        {/* Navigation Bar */}
        <div className="fixed top-0 left-0 right-0 z-50 p-8 flex justify-between items-center bg-gradient-to-b from-black/80 to-transparent backdrop-blur-sm">
          <div className="font-serif italic text-2xl tracking-tight">Vagabond</div>
          <div className="flex items-center gap-4">
            {user ? (
              <button 
                onClick={() => setShowProfile(true)}
                className="flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 hover:bg-white/20 transition-all group"
              >
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500 group-hover:text-black transition-all">
                  <User className="w-4 h-4" />
                </div>
                <span className="text-sm font-medium">{user.name}</span>
              </button>
            ) : (
              <button 
                onClick={() => setShowAuthModal(true)}
                className="px-6 py-2.5 rounded-2xl bg-emerald-500 text-black font-bold text-sm uppercase tracking-widest hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Background Atmosphere */}
        <div className="absolute inset-0 z-0">
          <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-[#050505] z-10" />
          <img 
            src="https://images.unsplash.com/photo-1548013146-72479768bada?q=80&w=2076&auto=format&fit=crop" 
            alt="Taj Mahal, India"
            className="w-full h-full object-cover opacity-60 scale-105 animate-pulse-slow"
            referrerPolicy="no-referrer"
          />
        </div>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          className="relative z-20 text-center max-w-4xl w-full"
        >
          <div className="flex items-center justify-center gap-2 mb-6">
            <div className="h-px w-12 bg-white/30" />
            <span className="text-xs uppercase tracking-[0.3em] font-medium text-white/60">India's Premium AI Concierge</span>
            <div className="h-px w-12 bg-white/30" />
          </div>
          
          <h1 className="text-6xl md:text-8xl font-serif italic mb-8 tracking-tight">
            Vagabond <span className="text-emerald-400">India</span>
          </h1>
          
          <p className="text-lg md:text-xl text-white/70 mb-12 max-w-2xl mx-auto font-light leading-relaxed">
            Explore the vibrant soul of India. From the majestic Himalayas to the serene backwaters, discover extraordinary places with AI-powered insights.
          </p>

          <div className="flex items-center justify-center gap-4 mb-12">
            <button 
              onClick={() => setMode('search')}
              className={cn(
                "px-6 py-2 rounded-full text-sm font-medium transition-all",
                mode === 'search' ? "bg-emerald-500 text-black" : "bg-white/5 text-white/60 hover:bg-white/10"
              )}
            >
              Quick Search
            </button>
            <button 
              onClick={() => setMode('itinerary')}
              className={cn(
                "px-6 py-2 rounded-full text-sm font-medium transition-all",
                mode === 'itinerary' ? "bg-emerald-500 text-black" : "bg-white/5 text-white/60 hover:bg-white/10"
              )}
            >
              Plan Itinerary
            </button>
            <button 
              onClick={() => setShowBookingModal(true)}
              className="px-6 py-2 rounded-full text-sm font-medium transition-all bg-white/10 text-white hover:bg-white/20 flex items-center gap-2"
            >
              <Ticket className="w-4 h-4" />
              Book a Tour
            </button>
          </div>

          <div className="max-w-2xl mx-auto space-y-4">
            {mode === 'search' ? (
              <form onSubmit={handleSearch} className="relative group">
                <div className="absolute inset-0 bg-white/5 backdrop-blur-xl rounded-full -m-1 group-focus-within:bg-white/10 transition-all duration-300" />
                <div className="relative flex items-center p-2 bg-white/10 border border-white/20 rounded-full shadow-2xl">
                  <div className="pl-4 text-white/40">
                    <Search className="w-5 h-5" />
                  </div>
                  <input 
                    type="text" 
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Where would you like to go?"
                    className="flex-1 bg-transparent border-none focus:ring-0 text-white placeholder:text-white/30 px-4 py-3 text-lg"
                  />
                  <button 
                    type="button"
                    onClick={() => setShowFilters(!showFilters)}
                    className={cn(
                      "p-3 rounded-full transition-colors mr-2",
                      showFilters || Object.values(filters).some(v => v) ? "bg-emerald-500 text-black" : "text-white/40 hover:bg-white/10"
                    )}
                  >
                    <Filter className="w-5 h-5" />
                  </button>
                  <button 
                    type="submit"
                    disabled={loading}
                    className="bg-white text-black px-8 py-3 rounded-full font-medium hover:bg-emerald-400 transition-colors flex items-center gap-2 disabled:opacity-50"
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Explore"}
                  </button>
                </div>
              </form>
            ) : (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="bg-white/5 backdrop-blur-2xl border border-white/10 rounded-[2rem] p-8 text-left shadow-2xl"
              >
                <div className="grid grid-cols-1 gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] uppercase tracking-widest text-white/40 font-semibold ml-1">Destination</label>
                    <div className="relative">
                      <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-400" />
                      <input 
                        type="text" 
                        placeholder="e.g. Udaipur, Rajasthan"
                        value={itineraryParams.destination}
                        onChange={(e) => setItineraryParams(prev => ({ ...prev, destination: e.target.value }))}
                        className="w-full bg-white/5 border border-white/10 rounded-2xl py-3 pl-12 pr-4 text-white placeholder:text-white/20 focus:border-emerald-500/50 focus:ring-0 transition-all"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-[10px] uppercase tracking-widest text-white/40 font-semibold ml-1">Start Date</label>
                      <div className="relative">
                        <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-400" />
                        <input 
                          type="date" 
                          value={itineraryParams.startDate}
                          onChange={(e) => setItineraryParams(prev => ({ ...prev, startDate: e.target.value }))}
                          className="w-full bg-white/5 border border-white/10 rounded-2xl py-3 pl-12 pr-4 text-white focus:border-emerald-500/50 focus:ring-0 transition-all [color-scheme:dark]"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] uppercase tracking-widest text-white/40 font-semibold ml-1">End Date</label>
                      <div className="relative">
                        <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-400" />
                        <input 
                          type="date" 
                          value={itineraryParams.endDate}
                          onChange={(e) => setItineraryParams(prev => ({ ...prev, endDate: e.target.value }))}
                          className="w-full bg-white/5 border border-white/10 rounded-2xl py-3 pl-12 pr-4 text-white focus:border-emerald-500/50 focus:ring-0 transition-all [color-scheme:dark]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="text-[10px] uppercase tracking-widest text-white/40 font-semibold ml-1">Interests</label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'history', label: 'History', icon: <History className="w-3 h-3" /> },
                        { id: 'food', label: 'Food', icon: <Utensils className="w-3 h-3" /> },
                        { id: 'adventure', label: 'Adventure', icon: <Activity className="w-3 h-3" /> },
                        { id: 'relaxation', label: 'Relaxation', icon: <Coffee className="w-3 h-3" /> },
                        { id: 'spiritual', label: 'Spiritual', icon: <Sparkles className="w-3 h-3" /> },
                        { id: 'culture', label: 'Culture', icon: <Globe className="w-3 h-3" /> },
                        { id: 'nature', label: 'Nature', icon: <Heart className="w-3 h-3" /> },
                      ].map(interest => (
                        <button
                          key={interest.id}
                          onClick={() => toggleInterest(interest.label)}
                          className={cn(
                            "px-4 py-2 rounded-xl text-xs flex items-center gap-2 transition-all border",
                            itineraryParams.interests.includes(interest.label) 
                              ? "bg-emerald-500 border-emerald-500 text-black" 
                              : "bg-white/5 border-white/10 text-white/60 hover:bg-white/10"
                          )}
                        >
                          {interest.icon}
                          {interest.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button 
                    onClick={() => handleSearch()}
                    disabled={loading}
                    className="w-full bg-emerald-500 text-black py-4 rounded-2xl font-bold uppercase tracking-widest text-sm hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-50 flex items-center justify-center gap-3"
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                      <>
                        <Sparkles className="w-5 h-5" />
                        Generate My Itinerary
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            )}

            {/* Filter Panel */}
            <AnimatePresence>
              {showFilters && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="bg-white/5 backdrop-blur-2xl border border-white/10 rounded-3xl p-6 text-left"
                >
                  <div className="flex justify-between items-center mb-6">
                    <h3 className="text-sm font-semibold uppercase tracking-widest text-emerald-400">Refine Search</h3>
                    <div className="flex items-center gap-4">
                      {Object.values(filters).some(v => v) && (
                        <button 
                          onClick={() => setFilters({ cuisine: '', priceRange: '', activityType: '' })}
                          className="text-[10px] uppercase tracking-widest text-white/40 hover:text-emerald-400 transition-colors"
                        >
                          Clear All
                        </button>
                      )}
                      <button onClick={() => setShowFilters(false)} className="text-white/40 hover:text-white">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    {/* Cuisine */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-white/60 uppercase tracking-wider">
                        <Utensils className="w-3 h-3" />
                        Cuisine
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {cuisines.map(c => (
                          <button
                            key={c}
                            onClick={() => updateFilter('cuisine', c)}
                            className={cn(
                              "px-3 py-1.5 rounded-lg text-xs transition-all",
                              filters.cuisine === c ? "bg-emerald-500 text-black" : "bg-white/5 text-white/60 hover:bg-white/10"
                            )}
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Price */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-white/60 uppercase tracking-wider">
                        <DollarSign className="w-3 h-3" />
                        Price Range
                      </div>
                      <div className="flex gap-2">
                        {priceRanges.map(p => (
                          <button
                            key={p}
                            onClick={() => updateFilter('priceRange', p)}
                            className={cn(
                              "px-4 py-1.5 rounded-lg text-xs transition-all flex-1",
                              filters.priceRange === p ? "bg-emerald-500 text-black" : "bg-white/5 text-white/60 hover:bg-white/10"
                            )}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Activity */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-white/60 uppercase tracking-wider">
                        <Activity className="w-3 h-3" />
                        Activity Type
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {activityTypes.map(a => (
                          <button
                            key={a}
                            onClick={() => updateFilter('activityType', a)}
                            className={cn(
                              "px-3 py-1.5 rounded-lg text-xs transition-all",
                              filters.activityType === a ? "bg-emerald-500 text-black" : "bg-white/5 text-white/60 hover:bg-white/10"
                            )}
                          >
                            {a}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {mode === 'search' && (
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {presets.map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => handleSearch(undefined, preset.label)}
                  className="px-4 py-2 rounded-full border border-white/10 bg-white/5 hover:bg-white/10 hover:border-white/30 transition-all text-sm flex items-center gap-2 text-white/60 hover:text-white"
                >
                  {preset.icon}
                  {preset.label}
                </button>
              ))}
            </div>
          )}
        </motion.div>

        <motion.div 
          animate={{ y: [0, 10, 0] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="absolute bottom-12 left-1/2 -translate-x-1/2 z-20 text-white/30"
        >
          <div className="flex flex-col items-center gap-2">
            <span className="text-[10px] uppercase tracking-widest">Scroll to discover</span>
            <div className="w-px h-12 bg-gradient-to-b from-white/30 to-transparent" />
          </div>
        </motion.div>
      </section>

      {/* Results Section */}
      <AnimatePresence>
        {(result || loading || error) && (
          <section 
            ref={scrollRef}
            className="min-h-screen bg-[#050505] py-24 px-6"
          >
            <div className="max-w-5xl mx-auto">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-32 space-y-6">
                  <div className="relative">
                    <div className="w-24 h-24 border-2 border-white/10 rounded-full animate-ping absolute" />
                    <div className="w-24 h-24 border-2 border-emerald-500/30 rounded-full animate-spin border-t-emerald-500" />
                  </div>
                  <div className="text-center">
                    <h3 className="text-xl font-serif italic mb-2">Mapping your journey...</h3>
                    <p className="text-white/40 text-sm">Consulting local guides and real-time data</p>
                  </div>
                </div>
              ) : error ? (
                <div className="bg-red-500/10 border border-red-500/20 p-8 rounded-3xl text-center">
                  <h3 className="text-xl font-medium text-red-400 mb-2">Something went wrong</h3>
                  <p className="text-red-300/60 mb-6">{error}</p>
                  <button 
                    onClick={() => handleSearch()}
                    className="px-6 py-2 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors"
                  >
                    Try Again
                  </button>
                </div>
              ) : result && (
                <div className="space-y-12">
                  {result.imageUrl && (
                    <motion.div 
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="relative h-[400px] w-full rounded-[3rem] overflow-hidden shadow-2xl border border-white/10"
                    >
                      <img 
                        src={result.imageUrl} 
                        alt="Destination" 
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                      <div className="absolute bottom-10 left-10">
                        <h2 className="text-4xl font-serif italic text-white">
                          {mode === 'search' ? query || "Your Discovery" : itineraryParams.destination}
                        </h2>
                      </div>
                      {user && (
                        <button 
                          onClick={async () => {
                            try {
                              await fetch('/api/profile/itineraries', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  destination: mode === 'search' ? query : itineraryParams.destination,
                                  content: result.text,
                                  image_url: result.imageUrl
                                })
                              });
                              alert('Itinerary saved to your profile!');
                            } catch (err) {
                              alert('Failed to save itinerary');
                            }
                          }}
                          className="absolute bottom-10 right-10 p-4 rounded-2xl bg-emerald-500 text-black hover:bg-emerald-400 transition-all shadow-xl flex items-center gap-2 font-bold uppercase tracking-widest text-xs"
                        >
                          <Save className="w-4 h-4" />
                          Save Itinerary
                        </button>
                      )}
                    </motion.div>
                  )}
                  
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="grid grid-cols-1 lg:grid-cols-3 gap-12"
                  >
                  {/* Main Content */}
                  <div className="lg:col-span-2 space-y-12">
                    <div className="space-y-4">
                      <div className="flex items-center gap-3 text-emerald-400">
                        <Navigation className="w-5 h-5" />
                        <span className="text-xs uppercase tracking-widest font-semibold">Recommendations</span>
                      </div>
                      <div className="markdown-body prose prose-invert max-w-none">
                        <Markdown>{result.text}</Markdown>
                      </div>
                    </div>
                  </div>

                  {/* Sidebar / Map Links */}
                  <div className="space-y-8">
                    <div className="sticky top-12">
                      <div className="flex items-center gap-3 text-emerald-400 mb-6">
                        <MapIcon className="w-5 h-5" />
                        <span className="text-xs uppercase tracking-widest font-semibold">Map Locations</span>
                      </div>
                      
                      <div className="space-y-4">
                        {result.groundingChunks.length > 0 ? (
                          result.groundingChunks.map((chunk, idx) => (
                            chunk.maps && (
                              <motion.a
                                key={idx}
                                initial={{ opacity: 0, x: 20 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: idx * 0.1 }}
                                href={chunk.maps.uri}
                                onClick={(e) => openMap(e, chunk.maps!.title, chunk.maps!.uri)}
                                className="group block p-4 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 hover:border-emerald-500/30 transition-all"
                              >
                                <div className="flex items-start justify-between">
                                  <div className="flex gap-3">
                                    <div className="mt-1 p-2 rounded-lg bg-emerald-500/10 text-emerald-400 group-hover:bg-emerald-500 group-hover:text-black transition-colors">
                                      <MapPin className="w-4 h-4" />
                                    </div>
                                    <div>
                                      <h4 className="font-medium text-white group-hover:text-emerald-400 transition-colors">
                                        {chunk.maps.title}
                                      </h4>
                                      <p className="text-xs text-white/40 mt-1">View on Google Maps</p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {user && (
                                      <button 
                                        onClick={async (e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          try {
                                            await fetch('/api/profile/bookmarks', {
                                              method: 'POST',
                                              headers: { 'Content-Type': 'application/json' },
                                              body: JSON.stringify({
                                                title: chunk.maps!.title,
                                                uri: chunk.maps!.uri
                                              })
                                            });
                                            alert('Location bookmarked!');
                                          } catch (err) {
                                            alert('Failed to bookmark location');
                                          }
                                        }}
                                        className="p-2 rounded-lg hover:bg-emerald-500/20 text-white/20 hover:text-emerald-400 transition-all"
                                        title="Bookmark this location"
                                      >
                                        <BookmarkIcon className="w-4 h-4" />
                                      </button>
                                    )}
                                    <ExternalLink className="w-4 h-4 text-white/20 group-hover:text-emerald-400 transition-colors" />
                                  </div>
                                </div>
                              </motion.a>
                            )
                          ))
                        ) : (
                          <div className="p-8 rounded-2xl border border-dashed border-white/10 text-center">
                            <p className="text-sm text-white/30">No direct map links found for this query.</p>
                          </div>
                        )}
                      </div>

                      {/* Quick Actions */}
                      <div className="mt-12 p-6 rounded-3xl bg-gradient-to-br from-emerald-500/10 to-transparent border border-emerald-500/20">
                        <h4 className="font-serif italic text-lg mb-4">Plan your visit</h4>
                        <div className="space-y-3">
                          <button className="w-full flex items-center justify-between p-3 rounded-xl bg-white/5 hover:bg-white/10 transition-colors text-sm group">
                            <span className="flex items-center gap-3">
                              <Clock className="w-4 h-4 text-emerald-400" />
                              Check opening hours
                            </span>
                            <ChevronRight className="w-4 h-4 text-white/20 group-hover:translate-x-1 transition-transform" />
                          </button>
                          <button className="w-full flex items-center justify-between p-3 rounded-xl bg-white/5 hover:bg-white/10 transition-colors text-sm group">
                            <span className="flex items-center gap-3">
                              <Star className="w-4 h-4 text-emerald-400" />
                              Save to bucket list
                            </span>
                            <ChevronRight className="w-4 h-4 text-white/20 group-hover:translate-x-1 transition-transform" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </div>
            )}
            </div>
          </section>
        )}
      </AnimatePresence>

      {/* Footer */}
      <footer className="mt-auto py-12 px-6 border-t border-white/5 bg-[#050505]">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="flex flex-col items-center md:items-start gap-2">
            <span className="font-serif italic text-2xl">Vagabond</span>
            <span className="text-xs text-white/30 tracking-widest uppercase">© 2026 Premium Travel AI</span>
          </div>
          
          <div className="flex gap-8 text-xs uppercase tracking-widest font-medium text-white/40">
            <a href="#" className="hover:text-white transition-colors">Destinations</a>
            <a href="#" className="hover:text-white transition-colors">Journal</a>
            <a href="#" className="hover:text-white transition-colors">About</a>
            <a href="#" className="hover:text-white transition-colors">Support</a>
          </div>

          <div className="flex gap-4">
            <div className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center hover:bg-white hover:text-black transition-all cursor-pointer">
              <Globe className="w-4 h-4" />
            </div>
            <div className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center hover:bg-white hover:text-black transition-all cursor-pointer">
              <MapPin className="w-4 h-4" />
            </div>
          </div>
        </div>
      </footer>

      <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />
      <ProfileSection isOpen={showProfile} onClose={() => setShowProfile(false)} />
    </div>
  );
}
