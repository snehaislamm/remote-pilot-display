import { AlertPanel } from './components/AlertPanel';
import { CommandPanel } from './components/CommandPanel';
import { EventLog } from './components/EventLog';
import { FlightData } from './components/FlightData';
import { StatusBar } from './components/StatusBar';
import { SystemsPanel } from './components/SystemsPanel';
import { TestHarness } from './components/TestHarness';
import { useGroundStation } from './useGroundStation';

export function App() {
  const { station, snapshot: s } = useGroundStation();
  return (
    <div className="app">
      <StatusBar
        s={s}
        onMasterWarning={() => station.acknowledgeLevel('warning')}
        onMasterCaution={() => station.acknowledgeLevel('caution')}
      />
      <main className="grid">
        <FlightData s={s} />
        <AlertPanel alerts={s.alerts} onAck={(id) => station.acknowledge(id)} />
        <SystemsPanel s={s} />
        <CommandPanel
          s={s}
          onArm={(c) => station.armCommand(c)}
          onConfirm={() => station.confirmCommand()}
          onCancel={() => station.cancelCommand()}
        />
        <EventLog log={s.log} />
      </main>
      <TestHarness s={s} onFault={(id, on) => station.setFault(id, on)} onSpeed={(n) => station.setSimSpeed(n)} />
      <footer className="disclaimer">
        Concept project with simulated data. Not affiliated with, or based on any system from, any aircraft
        manufacturer or operator.
      </footer>
    </div>
  );
}
