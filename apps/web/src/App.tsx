import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { GAME, SWARM, totalGenerations, turnsOf, type Moment } from '@swarmproof/sim';
import { PieceIcon } from './PieceIcon.tsx';
import { Session, type Snapshot } from './session.ts';

const PIECE_HINTS = {
  block: 'Solid. Gets in the way.',
  spikes: 'Deadly to touch.',
  saw: 'Deadly, and it moves.',
  bounce: 'Throws them into the air.',
  ice: 'Slippery ground.',
};

const MOMENTS: Record<Moment, string> = {
  'first try': 'First try',
  breakthrough: 'Breakthrough',
  'first through': 'First one through',
  cracked: 'Cracked it',
  'best try': 'Best try',
};

const plural = (count: number, word: string): string => `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`;
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
const seedFromAddress = (): number | undefined => {
  const seed = Number(new URLSearchParams(location.search).get('seed'));
  return Number.isInteger(seed) && seed > 0 ? seed : undefined;
};

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<Session>();
  useEffect(() => {
    const created = new Session();
    if (import.meta.env.DEV) Object.assign(window, { swarmproof: created }); // for automated checks
    setSession(created);
    void created.start(host.current!);
    return () => created.destroy();
  }, []);
  return (
    <main>
      {session && <Header session={session} />}
      <div className="level" ref={host} />
      {session && <Panel session={session} />}
    </main>
  );
}

const useSnapshot = (session: Session): Snapshot => useSyncExternalStore(session.subscribe, session.getSnapshot);

function Header({ session }: { session: Session }) {
  const { game, view, replay } = useSnapshot(session);
  const round = view === 'replay' && replay ? replay.round : (game?.round ?? 0);
  const playing = game && game.phase !== 'intro';
  return (
    <header>
      <h1>Swarmproof</h1>
      {playing && (
        <>
          <p>{round === 0 ? 'Warm-up' : `Round ${round} of ${GAME.rounds}`}</p>
          <ol className="rounds" aria-hidden="true">
            {Array.from({ length: GAME.rounds }, (_, i) => {
              const record = game.history.find((entry) => entry.round === i + 1);
              return <li key={i} className={record ? (record.cracked ? 'cracked' : 'stopped') : i + 1 === game.round ? 'now' : ''} />;
            })}
          </ol>
          <p className="tally" data-testid="total">Your traps have cost it {plural(totalGenerations(game), 'generation')}</p>
        </>
      )}
    </header>
  );
}

/** The area under the level: what is happening, and what the visitor can do. */
function Panel({ session }: { session: Session }) {
  const snapshot = useSnapshot(session);
  const { view, error, notice, game } = snapshot;
  return (
    <section className="panel" data-testid="panel" data-view={view}>
      {notice && <p className="notice" role="status">{notice}</p>}
      {error ? (
        <Message title="Something went wrong" text={error}>
          {game?.phase === 'training' && <Button primary onClick={() => session.retryTraining()}>Try again</Button>}
        </Message>
      ) : (
        <Content session={session} snapshot={snapshot} />
      )}
    </section>
  );
}

function Content({ session, snapshot }: { session: Session; snapshot: Snapshot }) {
  switch (snapshot.view) {
    case 'loading':
      return <Message title="Loading…" />;
    case 'home':
      return (
        <Message
          title="Build a level the AI can’t beat"
          text={`${SWARM.size} tiny brains start out knowing nothing. Each round you add one trap, and they evolve until they get past it. You have ${GAME.rounds} rounds to stop them, but you must be able to beat the level yourself.`}
        >
          <Button primary onClick={() => session.startGame(seedFromAddress() ?? randomSeed())}>Release the swarm</Button>
        </Message>
      );
    case 'first try':
      return <FirstTry session={session} snapshot={snapshot} />;
    case 'training':
      return <Training snapshot={snapshot} />;
    case 'replay':
      return <Replay session={session} snapshot={snapshot} />;
    case 'result':
      return <Result session={session} snapshot={snapshot} />;
    case 'building':
      return <Building session={session} snapshot={snapshot} />;
    case 'playing':
      return <Playing session={session} snapshot={snapshot} />;
    case 'end':
      return <End session={session} snapshot={snapshot} />;
  }
}

function Message({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="message">
      <div aria-live="polite">
        <h2>{title}</h2>
        {text && <p>{text}</p>}
      </div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

function Button({ primary, ...props }: { primary?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode; pressed?: boolean }) {
  const { pressed, onClick, ...rest } = props;
  return (
    <button
      type="button"
      className={primary ? 'primary' : undefined}
      aria-pressed={pressed}
      {...rest}
      onClick={(event) => {
        event.currentTarget.blur(); // so Space goes to the game, not back to the button
        onClick();
      }}
    />
  );
}

function FirstTry({ session, snapshot }: { session: Session; snapshot: Snapshot }) {
  const status = useSyncExternalStore(session.subscribeStatus, session.getStatus);
  const warmUp = snapshot.game?.round === 0;
  const counts = status ? `${status.alive} still going, ${status.deaths} dead, ${status.finished} made it.` : '';
  return (
    <Message
      title={warmUp ? 'These brains are completely random' : 'The swarm meets your trap'}
      text={<>{warmUp && 'They have never seen a level before. The green door is the exit. '}<span className="numbers">{counts}</span></>}
    >
      <Button onClick={() => session.endFirstTry()}>Skip</Button>
    </Message>
  );
}

function Training({ snapshot: { live, game } }: { snapshot: Snapshot }) {
  return (
    <div className="message">
      <div>
        <h2>{game?.round === 0 ? live.lesson > 0 ? 'Practising for you…' : 'Learning to walk…' : live.secondWind ? 'One last push!' : 'The swarm is evolving…'}</h2>
        <p>
          {live.lesson > 0
            ? 'Before you get involved, the swarm runs a few practice courses with traps on them.'
            : live.secondWind
            ? 'The best one survived your traps but got stuck, so the swarm gets a second wind.'
            : 'The best few are copied with small random changes, over and over. Orange marks where they die.'}
        </p>
      </div>
      <dl className="numbers">
        <div><dt>Generation</dt><dd>{live.generation}</dd></div>
        <div><dt>Deaths</dt><dd>{live.deaths.toLocaleString('en')}</dd></div>
        <div><dt>Made it</dt><dd>{live.finished} of {SWARM.size}</dd></div>
        {game?.round !== 0 && live.stalledFor >= 5 && <div><dt>Gives up in</dt><dd>{plural(live.givesUpIn, 'generation')}</dd></div>}
      </dl>
    </div>
  );
}

function Replay({ session, snapshot: { replay } }: { session: Session; snapshot: Snapshot }) {
  if (!replay) return null;
  const { keys, index, speed } = replay;
  const key = keys[index];
  return (
    <div className="message">
      <div>
        <h2>Generation {key.generation}: {MOMENTS[key.moment].toLowerCase()}</h2>
        <p>
          {key.finished ? `${key.finished} of ${key.agents.length} made it.` : `Nobody made it${key.died ? `, and ${key.died} of ${key.agents.length} died` : ''}.`}{' '}
          The outlined one did best. Matching colours are related.
        </p>
        <div className="keys" role="group" aria-label="Key generations">
          {keys.map((entry, i) => (
            <Button key={entry.generation} pressed={i === index} onClick={() => session.showKey(i)}>
              {MOMENTS[entry.moment]} <small>gen {entry.generation}</small>
            </Button>
          ))}
        </div>
      </div>
      <div className="actions">
        <div className="speeds" role="group" aria-label="Speed">
          {[0.5, 1, 2, 4].map((option) => (
            <Button key={option} pressed={speed === option} onClick={() => session.setSpeed(option)}>{option}×</Button>
          ))}
        </div>
        <Button primary onClick={() => void session.endReplay()}>Continue</Button>
      </div>
    </div>
  );
}

function Result({ session, snapshot: { record, game } }: { session: Session; snapshot: Snapshot }) {
  if (!record || !game) return null;
  const again = (
    <>
      <Button onClick={() => void session.copyCode()}>Copy game code</Button>
      <Button onClick={() => void session.watchRound(record.round)}>Watch the replay</Button>
    </>
  );
  if (game.phase === 'proving') {
    return (
      <Message
        title="The swarm gave up!"
        text={`${record.secondWind ? 'Even a second wind was not enough. ' : ''}After ${plural(record.generations, 'generation')} it had stopped getting anywhere. Now prove your ${record.pieceName?.toLowerCase()} can be beaten: start where the swarm last stood before it, reach the exit, and you win.`}
      >
        {again}
        <Button primary onClick={() => session.play()}>Beat it yourself</Button>
      </Message>
    );
  }
  if (record.round === 0) {
    return (
      <Message title="They have learned to run. Now stop them." text={`It took ${plural(record.generations, 'generation')} to learn this level. Then they practised on a few with traps, so they are ready for you. Add your first one.`}>
        {again}
        <Button primary onClick={() => session.build()}>Choose a trap</Button>
      </Message>
    );
  }
  const title =
    record.generations === 1
      ? `Your ${record.pieceName?.toLowerCase()} didn’t slow them down`
      : `It took ${plural(record.generations, 'generation')} to beat your ${record.pieceName?.toLowerCase()}`;
  return (
    <Message title={title} text={`${record.secondWind ? 'They were about to give up, then found a second wind. ' : ''}Orange marks where they died. Put the next trap where it will hurt.`}>
      {again}
      <Button primary onClick={() => session.build()}>Choose the next trap</Button>
    </Message>
  );
}

function Building({ session, snapshot: { offer, placing } }: { session: Session; snapshot: Snapshot }) {
  const canTurn = placing !== undefined && turnsOf(placing.template) > 1;
  const canPlace = placing !== undefined && placing.fixed && !placing.problem;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (event.code in moves) session.nudge(...moves[event.code]);
      else if (event.code === 'KeyR') session.turn();
      else if (event.code === 'Enter' && !(event.target instanceof HTMLButtonElement)) session.place();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session]);

  const hint = !placing
    ? 'Pick one of these three.'
    : (placing.problem ??
      (placing.warning
        ? 'This may be impossible, even for you. You can still try it.'
        : placing.fixed
          ? 'Ready. Click somewhere else to move it.'
          : 'Click on the level to put it down.'));
  return (
    <div className="message building">
      <div className="offer" role="group" aria-label="Pieces">
        {offer.map((template) => (
          <button
            key={template.id}
            type="button"
            className="piece"
            aria-pressed={placing?.template.id === template.id}
            onClick={(event) => { event.currentTarget.blur(); session.choose(template); }}
          >
            <PieceIcon template={template} />
            <strong>{template.name}</strong>
            <small>{PIECE_HINTS[template.shape.type]}</small>
          </button>
        ))}
      </div>
      <div className="place">
        <p aria-live="polite" className={placing?.problem ? 'problem' : placing?.warning ? 'warning' : undefined} data-testid="hint">{hint}</p>
        <div className="actions">
          <Button onClick={() => session.play()}>Play the level</Button>
          <Button disabled={!canTurn} onClick={() => session.turn()}>Turn (R)</Button>
          <Button primary disabled={!canPlace} onClick={() => session.place()}>Send in the swarm</Button>
        </div>
      </div>
    </div>
  );
}

function Playing({ session, snapshot: { play, game } }: { session: Session; snapshot: Snapshot }) {
  const status = useSyncExternalStore(session.subscribeStatus, session.getStatus);
  if (!play) return null;
  const { proving, partWay, finishedIn, ghostTime } = play;
  const back = game?.phase === 'building' ? 'Back to building' : 'Back to your result';
  if (finishedIn !== undefined) {
    const race = ghostTime === undefined ? '' : ghostTime > finishedIn ? ` The swarm’s best is ${ghostTime.toFixed(2)} s, so you win.` : ` The swarm’s best is ${ghostTime.toFixed(2)} s.`;
    return (
      <Message title={proving ? 'You did it!' : `You finished in ${finishedIn.toFixed(2)} s`} text={proving ? partWay ? `The swarm got you that far. You did the part it never could, in ${finishedIn.toFixed(2)} s.` : `You beat it in ${finishedIn.toFixed(2)} s. The swarm never could.` : race}>
        {!proving && <Button onClick={() => session.restartPlay()}>Play again (R)</Button>}
        <Button primary onClick={() => session.stopPlaying()}>{proving ? 'See your result' : back}</Button>
      </Message>
    );
  }
  const numbers = `${(status?.seconds ?? 0).toFixed(1)} s · ${plural(status?.deaths ?? 0, 'death')}`;
  return (
    <Message
      title={proving ? 'Prove it can be beaten' : 'Your turn'}
      text={
        <>
          <span className="numbers">{status?.playing === 'ready' ? 'Move or jump to start.' : numbers}</span>{' '}
          <kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd> to move, <kbd>Space</kbd> to jump (hold to go higher), <kbd>R</kbd> to restart.
          Jump against a wall to wall-jump. {partWay ? 'You start where the swarm’s best run last stood before your trap. The faint one shows what it did next.' : 'The faint one is the swarm’s best run.'}
        </>
      }
    >
      {proving ? (
        <Button onClick={() => session.takeBack()}>I can’t. Swap my {game?.pieceNames.at(-1)?.toLowerCase()}</Button>
      ) : (
        <Button onClick={() => session.stopPlaying()}>{back}</Button>
      )}
    </Message>
  );
}

function End({ session, snapshot: { game } }: { session: Session; snapshot: Snapshot }) {
  if (!game) return null;
  const won = game.phase === 'won';
  const total = totalGenerations(game);
  return (
    <div className="message end">
      <div>
        <h2>{won ? 'Swarmproof!' : 'The swarm survived'}</h2>
        <p data-testid="score">
          {won
            ? `You stopped the swarm in round ${game.round} of ${GAME.rounds} and beat the part it could not. Stopping it sooner is better.`
            : `It got past all ${GAME.rounds} of your traps, but you made it work for ${plural(total, 'generation')}. More is better.`}
        </p>
        <ol className="history">
          {game.history.map((record) => (
            <li key={record.round}>
              <Button onClick={() => void session.watchRound(record.round)}>
                {record.pieceName ?? 'Warm-up'} <small>{record.cracked ? plural(record.generations, 'generation') : 'gave up'}</small>
              </Button>
            </li>
          ))}
        </ol>
      </div>
      <div className="actions">
        <Button onClick={() => void session.copyCode()}>Copy game code</Button>
        <Button onClick={() => session.play()}>Play the level</Button>
        <Button primary onClick={() => session.leaveGame()}>New game</Button>
      </div>
    </div>
  );
}
