import React from "react";
import { Redirect, Link } from "react-router-dom";
//import ReactModal from 'react-modal';
import { Modal } from 'react-responsive-modal';
import 'react-responsive-modal/styles.css';
import { authStates, withAuth } from "../components/auth";
import { withCompany } from "../components/company";
import { isManagerRole } from "../utils/companyModel";
import Firebase from "firebase";
import { signOut, initialize } from "../utils/firebase";
import Loader from "../components/loader";
//import logo from '../mylogo.png';
import emailjs from '@emailjs/browser';
import MobileHome from '../components/MobileHome';

function handleSignOut() {
  signOut()
    .then(() => {
      console.log("Signed Out");
    })
    .catch(e => {
      console.log("Error signing out", e);
    });
}




class Home extends React.Component {
  constructor(props){
    super(props);
    this.state = {
      value: '',
      cimnev: '',
      vendeg: '',
      tetel: '',
      modcat: '',
      price: [],
      ar: '',
      id: '',
      idt: '',
      rev: [],
      items: [],
      termekek: [],
      lista: [],
      nevek: [],
      ter: 0,
      zero: 0,
      bevtl: [],
      user: '',
      dolgozo: '',
      szamlalo: null,
      isVisible: true,
      currentDate: new Date(),
      customCategories: [],
    };

    this.handleChange = this.handleChange.bind(this);
    this.handleSubmit = this.handleSubmit.bind(this);
    this.handleSubmitTerm = this.handleSubmitTerm.bind(this);
    this.handleSubmitFiz = this.handleSubmitFiz.bind(this);
    this.handleSubmitTetelTorles = this.handleSubmitTetelTorles.bind(this);
    this.handleZaras = this.handleZaras.bind(this);
  }

  handleChange(event) {
    this.setState({value: event.target.value});
  }
  
  handleZaras(e) {
    e.preventDefault();
    initialize();
    const itemsRef = Firebase.database().ref(`companyData/${this.state.companyId}/rev`);
    itemsRef.remove();
    let numbers = this.state.lista
    let result = numbers.filter(item => item.vendeg)
    var templateParams = {
      to_name: "Rebeka",
      from_name1: "Pöpi",
      message1: "Forró csoki, espresso, tej 1 dl",
      from_name2: "Levi",
      message2: "Whiskey cola, GinTonic, Coca-cola",
      from_name3: "Zoli",
      message3: "Ásványvíz, tej, sör",
      from_name4: "Péter",
      message4: "Lottó, tej, bubisvíz",
      
    };
    console.log(result)
    emailjs.send('service_gbavh8e', 'template_gnhu46w', templateParams, 'XThjOXCqFi54k7hk-')
      .then(function(response) {
         console.log('SUCCESS!', response.status, response.text);
      }, function(error) {
         console.log('FAILED...', error);
      });
  }

  sendEmail(e){
    e.preventDefault();
    let numbers = this.state.lista
    let result = numbers.filter(item => item.vendeg)
    console.log(result)
    emailjs.sendForm('service_gbavh8e', 'template_gnhu46w', {message_html: result, from_name: "VárosKútIvó Zárás"}, 'XThjOXCqFi54k7hk-')
      .then((result) => {
          console.log(result.text);
      }, (error) => {
          console.log(error.text);
      });
  };

  

  handleSubmit(e) {
    e.preventDefault();
    initialize();
    const itemsRef = Firebase.database().ref(`companyData/${this.state.companyId}/items`);
    const item = {
      user: this.state.value
    }
    itemsRef.push(item);
    this.setState({
      value: '',
    });
  }

  handleSubmitFiz = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const { companyId, id, cimnev, lista } = this.state;
    if (!companyId || !id || !cimnev) return;
    const total = lista.filter(line => line.vendeg === cimnev)
      .reduce((sum, line) => sum + Number(line.ar || 0) * Number(line.szamlalo || 0), 0);
    if (!Number.isFinite(total) || total < 0) {
      alert("Érvénytelen rendelési végösszeg.");
      return;
    }
    try {
      const orderRef = Firebase.database().ref("companyData/" + companyId + "/items/" + id);
      const currentOrder = await orderRef.once("value");
      if (!currentOrder.exists() || currentOrder.val().user !== cimnev) {
        alert("A vendég már nem szerepel a listában.");
        return;
      }
      const linesRef = Firebase.database().ref("companyData/" + companyId + "/tetelek");
      const snapshot = await linesRef.once("value");
      const updates = {};
      snapshot.forEach(child => {
        if (child.val().vendeg === cimnev) updates[child.key] = null;
      });
      // One atomic multi-location write prevents recording revenue without closing the order.
      const revenueKey = Firebase.database().ref("companyData/" + companyId + "/rev").push().key;
      const atomicUpdates = {
        ["companyData/" + companyId + "/rev/" + revenueKey]: { vegosszeg: total, createdAt: Date.now(), createdBy: this.props.user.uid },
        ["companyData/" + companyId + "/items/" + id]: null
      };
      Object.keys(updates).forEach(key => { atomicUpdates["companyData/" + companyId + "/tetelek/" + key] = null; });
      await Firebase.database().ref().update(atomicUpdates);
      this.setState({ cimnev: "", id: "", openModalllll: false });
    } catch (error) {
      console.error("Fizetés sikertelen:", error);
      alert("A fizetés feldolgozása nem sikerült. Ellenőrizd az adatokat!");
    }
  };

  // A Firebase transaction prevents parallel mobile clients from overwriting stock.
  adjustIngredients = async (productName, factor) => {
    const { companyId } = this.state;
    const productsSnapshot = await Firebase.database().ref("companyData/" + companyId + "/sale")
      .orderByChild("nev").equalTo(productName).once("value");
    const products = productsSnapshot.val();
    if (!products) return;
    const product = products[Object.keys(products)[0]];
    const ingredients = Object.entries(product.ingredients || {});
    const adjusted = [];
    try {
      for (const [name, amount] of ingredients) {
        const change = Number(amount) * factor;
        if (!Number.isFinite(change)) throw new Error("Hibás alapanyag-mennyiség: " + name);
        const quantityRef = Firebase.database().ref("companyData/" + companyId + "/warehouse/" + name + "/quantity");
        const result = await quantityRef.transaction(current => {
          if (current === null || current === undefined) return undefined;
          const next = Number(current) + change;
          if (!Number.isFinite(next) || next < -0.000001) return undefined;
          return Math.round(Math.max(0, next) * 10000) / 10000;
        }, undefined, false);
        if (!result.committed) throw new Error("Nincs elegendő készlet: " + name);
        adjusted.push([quantityRef, change]);
      }
    } catch (error) {
      // Best-effort rollback of previously changed ingredients.
      for (const [ref, change] of adjusted.reverse()) {
        await ref.transaction(current => current === null ? undefined :
          Math.round((Number(current) - change) * 10000) / 10000);
      }
      throw error;
    }
  };

  handleSubmitTetelTorles = async e => {
    if (e && e.preventDefault) e.preventDefault();
    const itemRef = Firebase.database().ref("companyData/" + this.state.companyId + "/tetelek/" + this.state.idt);
    try {
      const snapshot = await itemRef.once("value");
      const item = snapshot.val();
      if (!item) return;
      await this.adjustIngredients(item.tetel, Number(item.szamlalo) || 0);
      await itemRef.remove();
      this.setState({ openModalll: false });
    } catch (error) {
      alert(error.message || "A tétel törlése sikertelen.");
    }
  };

  decrementSzamlalo = async itemId => {
    const ref = Firebase.database().ref("companyData/" + this.state.companyId + "/tetelek/" + itemId);
    try {
      const snapshot = await ref.once("value");
      const item = snapshot.val();
      if (!item || Number(item.szamlalo) <= 0) return;
      await this.adjustIngredients(item.tetel, 1);
      if (Number(item.szamlalo) === 1) await ref.remove();
      else await ref.transaction(current => current && Number(current.szamlalo) > 0 ?
        { ...current, szamlalo: Number(current.szamlalo) - 1 } : undefined);
    } catch (error) {
      alert(error.message || "Nem sikerült csökkenteni a mennyiséget.");
    }
  };

  incrementSzamlalo = async itemId => {
    const ref = Firebase.database().ref("companyData/" + this.state.companyId + "/tetelek/" + itemId);
    try {
      const snapshot = await ref.once("value");
      const item = snapshot.val();
      if (!item) return;
      await this.adjustIngredients(item.tetel, -1);
      await ref.transaction(current => current ?
        { ...current, szamlalo: Number(current.szamlalo || 0) + 1 } : undefined);
    } catch (error) {
      alert(error.message || "Nincs elegendő készlet.");
    }
  };

  handleSubmitTerm = async () => {
    const { companyId, cimnev, tetel, ar } = this.state;
    if (!companyId || !cimnev || !tetel || !Number.isFinite(Number(ar)) || Number(ar) < 0) {
      alert("Válassz vendéget és érvényes terméket!");
      return;
    }
    const ref = Firebase.database().ref("companyData/" + companyId + "/tetelek");
    try {
      const snapshot = await ref.orderByChild("tetel").equalTo(tetel).once("value");
      let existingId = null;
      snapshot.forEach(child => {
        if (child.val().vendeg === cimnev) existingId = child.key;
      });
      await this.adjustIngredients(tetel, -1);
      if (existingId) {
        await ref.child(existingId).transaction(current => current ?
          { ...current, szamlalo: Number(current.szamlalo || 0) + 1 } : undefined);
      } else {
        await ref.push({ vendeg: cimnev, tetel, ar: Number(ar), szamlalo: 1 });
      }
      this.onCloseModal();
      this.setState({ tetel: "", ar: "", szamlalo: 1 });
    } catch (error) {
      alert(error.message || "Nem sikerült hozzáadni a terméket.");
    }
  };

toggleFullScreen() {
  let elem = document.documentElement;

  if (!document.fullscreenElement && !document.mozFullScreenElement &&
      !document.webkitFullscreenElement && !document.msFullscreenElement) {
      if (elem.requestFullscreen) {
          elem.requestFullscreen();
      } else if (elem.mozRequestFullScreen) {
          elem.mozRequestFullScreen();
      } else if (elem.webkitRequestFullscreen) {
          elem.webkitRequestFullscreen(Element.ALLOW_KEYBOARD_INPUT);
      } else if (elem.msRequestFullscreen) {
          elem.msRequestFullscreen();
      }
  } else {
      if (document.exitFullscreen) {
          document.exitFullscreen();
      } else if (document.mozCancelFullScreen) {
          document.mozCancelFullScreen();
      } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
      } else if (document.msExitFullscreen) {
          document.msExitFullscreen();
      }
  }
}


  onClickButton = e =>{
    e.preventDefault()
    this.setState({openModal : true})
}

onClickButtonnn = e =>{
  e.preventDefault()
  this.setState({openModalll : true})
}
onClickButtonnnn = e =>{
  e.preventDefault()
  this.setState({openModallll : true})
}

onClickBbuttonnnn = e =>{
  e.preventDefault()
  this.setState({openModalllll : true})
}

onCloseModal = ()=>{
  this.setState({openModal : false})
}
onCloseModalll = ()=>{
  this.setState({openModalll : false})
}
onCloseModallll = ()=>{
  this.setState({openModallll : false})
}
onCloseMmodallll = ()=>{
  this.setState({openModalllll : false})
}

componentDidMount() {
  initialize();
  this.dbListeners = [];
  const companyId = this.props.companyId;
  this.setState({
    dolgozo: (this.props.user && this.props.user.email) || "",
    companyId,
  });
  const observe = (section, onValue) => {
    const ref = Firebase.database().ref("companyData/" + companyId + "/" + section);
    const callback = snapshot => onValue(snapshot.val() || {});
    ref.on("value", callback);
    this.dbListeners.push([ref, callback]);
  };
  observe("categories", entries => this.setState({ customCategories: Object.values(entries) }));
  observe("items", entries => this.setState({
    items: Object.entries(entries).map(([id, value]) => ({ id, user: value.user }))
  }));
  observe("sale", entries => this.setState({
    termekek: Object.entries(entries).map(([id, value]) => ({
      id, cat: value.cat, ar: value.ar, nev: value.nev,
      ingredients: Object.entries(value.ingredients || {}).map(([name, quantity]) => ({ name, quantity }))
    }))
  }));
  // Revenue is manager-only in the rules; staff can still record payments.
  if (isManagerRole(this.props.companyRole)) {
    observe("rev", entries => this.setState({
      bevtl: Object.values(entries).map(value => ({ ossz: Number(value.vegosszeg) || 0 }))
    }));
  }
  observe("tetelek", entries => this.setState({
    lista: Object.entries(entries).map(([id, value]) => ({
      id, ar: value.ar, tetel: value.tetel, vendeg: value.vendeg,
      szamlalo: value.szamlalo
    }))
  }));
  this.timer = setInterval(() => this.setState({ currentDate: new Date() }), 1000);
}

componentWillUnmount() {
  clearInterval(this.timer);
  for (const [ref, callback] of (this.dbListeners || [])) ref.off("value", callback);
}

  render() {
    if (this.props.authState === authStates.INITIAL_VALUE) {
      return <Loader />;
    }

    if (this.props.authState === authStates.LOGGED_OUT) {
      return <Redirect to="/login"></Redirect>;
    }
    let numbers = this.state.lista;
    let result = numbers.filter(item => item.vendeg === this.state.cimnev).reduce((total, currentValue) => total + Number(currentValue.ar || 0) * Number(currentValue.szamlalo || 0),0);           
    let bevtl = this.state.bevtl;
    let resultt = bevtl.reduce((total, currentValue) => total + Number(currentValue.ossz || 0),0);

    const { currentDate } = this.state;
  
    return (
      <>
      <MobileHome
        guests={this.state.items}
        products={this.state.termekek}
        lines={this.state.lista}
        categories={this.state.customCategories}
        selectedGuest={this.state.cimnev}
        employee={this.state.dolgozo}
        revenue={resultt}
        selectGuest={guest => this.setState({ cimnev: guest.user, id: guest.id })}
        createGuest={name => {
          const guestRef = Firebase.database().ref("companyData/" + this.state.companyId + "/items").push();
          guestRef.set({ user: name });
          this.setState({ cimnev: name, id: guestRef.key });
        }}
        addProduct={product => this.setState({ szamlalo: 1, ar: product.ar, tetel: product.nev }, () => this.handleSubmitTerm())}
        onIncrement={this.incrementSzamlalo}
        onDecrement={this.decrementSzamlalo}
        onDelete={id => this.setState({ idt: id }, () => this.handleSubmitTetelTorles({ preventDefault() {} }))}
        onPay={() => this.handleSubmitFiz({ preventDefault() {} })}
      />
      <div className="nexa-desktop"><div className="container">
        <div className="grid">
          <div className="innergrid">
            <div className="grid-item lt-radius innergrid-full-button mobilonnemkell">
              {/*<button className="button" onClick={this.handleZaras}> ZÁRÁS </button>*/}
              <button className="fullscreen-button" onClick={this.toggleFullScreen.bind(this)}>Fullscreen</button>
            </div>
            <div className="grid-item innergrid-admin-button">
            {this.state.isVisible && (
              <div className="inner" style={{ width: "100%"}}>
                <Link className="admintext" to="/admin">Admin</Link>
              </div>
            )}
            </div>
            <div className="grid-item dolgozo mobilonnemkell">
              <h2>{this.state.dolgozo}</h2>
            </div>
            <div className="grid-item mobilonnemkell">
              <h2>{currentDate.toLocaleDateString()}</h2>
            </div>
            <div className="grid-item mobilonnemkell">
              <h2>{currentDate.toLocaleTimeString()}</h2>
            </div>
            <div className="grid-item rt-radius innergrid-kijel-button mobilonnemkell ">
            <button style={{ width: "100%", fontSize: "1rem"}} onClick={handleSignOut}> Kijelentkezés </button>
            </div>
          </div>

          <div className="innergrid-secondrow">
            <div className="grid-item mobilonnemkell">
              <p>{resultt} Ft</p>
            </div>
            <div className="grid-item mobilonnemkell">
              <h2 style={{fontSize: "3rem"}}>{this.state.cimnev}</h2>
            </div>

            

            <div className="grid-item innergrid-plus-button">
                <button onClick={this.onClickButton} className="buttonprof"> + </button>
                {this.state.openModal && (
                  <div className="modal" open={this.state.openModal} onClose={this.onCloseModal}>
                    <span className="close" onClick={() => {this.setState({openModal: false})}}>&times;</span>
                    <div className="modal-content">
                    <div className="modd">
                      <div className="szuro">
                        {this.state.customCategories.map((cat, idx) => (
                          <button key={idx} className="modalhozz" onClick={() => this.setState({ modcat: cat })}>
                            {cat}
                          </button>
                        ))}
                      </div>


                    <ul className="termlist">
                      {this.state.termekek.filter(item => item.cat === this.state.modcat).map((item) => {
                        return (
                          <li className="nevekli" onClick={() =>
                            this.setState(
                              {
                                szamlalo: 1,
                                ar: item.ar,
                                tetel: item.nev
                              },
                              () => {
                                this.handleSubmitTerm();
                              }
                            )
                          } key={item.id}>
                            <h4>{item.nev}</h4>
                            <h3>{item.ar} Ft</h3>
                            
                          {/*enis.can.write=prg'name'*/}
                          </li>
                        )
                      })}
                    </ul>

                    </div>

                    
                  {/*<button className="modalhozz" onClick={this.handleSubmitTerm}>Hozzáad</button>*/}
                      
                  </div>
                
                    
                </div>
              )}
            </div>
            <div className="grid-item innergrid-fiz-button">
                <Modal open={this.state.openModalllll} onClose={this.onCloseMmodallll}>
                  <h6>BIZTOSAN FIZET?</h6>
                  <button className="modalhozz" onClick={this.handleSubmitFiz}>FIZET</button>
                  <button className="buttonr" onClick={this.onCloseMmodallll}>MÉGSE</button>
                </Modal>
                <button className="buttonfiz" onClick={this.onClickBbuttonnnn}> Fizetés </button>
            </div>
          </div>

          <div className="innergrid-3rdrow">
            <div className="grid-item vendeglista mobilonnemkell">
              <h2>Vendéglista</h2>
            </div>
            <div className="grid-item-left fizetendo-mobile">
              <h2 className="fizetendo-left-align">Fizetendő: {result} Ft</h2>
            </div>
          </div>

          <div className="innergrid-4throw">
            <div className="grid-item gridlist-padding lb-radius bordernone">
              <form onSubmit={this.handleSubmit}>
                <div className="mobilhozzaad">
                <label>
                  <input type="text" value={this.state.value} placeholder="Vendég neve" onChange={this.handleChange} />
                </label>
                <input className="ipuntplus" type="submit" value="+" />
                </div>
              </form>
              <ul className="gridlist">
                {this.state.items.map((item) => {
                  return (
                    <li className="nevekli" onClick={() => {this.setState({cimnev: item.user}); this.setState({ter: result}); this.setState({id: item.id})}} key={item.id}>
                      {item.user}
                    </li>
                  )
                })}
              </ul>
            </div>
            <div className="grid-item rb-radius">
              <ul className="cucclist">
                {this.state.lista.filter(item => item.vendeg === this.state.cimnev).map((item) => {
                  let szamlalo = item.szamlalo;
                  return (
                  <li  key={item.id}>
                    <div className="tetelelista">
                    <div className="szamlalo">{item.ar * szamlalo} Ft</div>
                    <div className="szamlalo">{szamlalo} db</div>
                    <div className="cucclihozz">{item.tetel}</div>
                    <div className="szamlalop" onClick={() => this.incrementSzamlalo(item.id)}>+</div>
                    <div className="szamlalom" onClick={() => this.decrementSzamlalo(item.id)}>-</div>
                    <div className="szamlalok" onClick={() => {this.setState({openModalll: true}); this.setState({idt: item.id})}}>törlés</div>
                    </div>
                  </li>
                  )
                })}
              </ul>
              {this.state.openModalll && (
                <div className="modal">
                  <div className="modal-content">
                    <span className="close" onClick={() => {this.setState({openModalll: false})}}>&times;</span>
                    <h6>BIZTOSAN TÖRÖLNI AKAROD EZT A TÉTELT?</h6>
                    <button className="modalhozz" onClick={this.handleSubmitTetelTorles}>TÖRLÉS</button>
                  </div>
                </div>
              )}
              
            </div>
          </div>  
        </div>
      </div></div>
      </>
    );
  }
   
}

export default withAuth(withCompany(Home));
