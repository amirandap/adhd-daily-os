import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { MVPView, TimelineView, IncidentReportForm } from './components';
import { PapaView } from './components';
import { CalendarTimelineView } from './components/CalendarTimelineView';
import { AppProvider } from './context/AppContext';
import './App.css';

/**
 * Componente principal de la aplicación
 * Arquitectura basada en contextos y servicios
 */
function App() {
  return (
    <AppProvider>
      <Router>
        <Routes>
          {/* Ruta principal para el niño (cards) */}
          <Route path="/" element={<MVPView />} />
          
          {/* Timeline con tareas estáticas */}
          <Route path="/timeline" element={<TimelineView />} />
          
          {/* Nuevo timeline con calendario ICS */}
          <Route path="/calendario" element={<CalendarTimelineView />} />
          
          {/* Ruta para papá/mamá - timeline */}
          <Route path="/papa" element={<PapaView />} />
          
          {/* Ruta para registro de incidentes */}
          <Route path="/incidentes" element={<IncidentReportForm />} />
          
          {/* Fallback a la ruta principal */}
          <Route path="*" element={<MVPView />} />
        </Routes>
      </Router>
    </AppProvider>
  );
}

export default App;
