using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

namespace MenuKopcode {
 static class Program {
  public const string Origin="https://menu.kopcode.com.br";
  public const int Port=17863;
  public static readonly string Dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MenuKopcodePrinter");
  [STAThread] static void Main(string[] args) {
   if(args.Length>0&&args[0]=="--self-test"){
    Environment.Exit(IsAuthorized("POST","/v2/print","menu.kopcode.com.br",Origin,"token","token") && !IsAuthorized("POST","/v2/print","menu.kopcode.com.br","https://example.com","token","token") && !IsAuthorized("POST","/v2/print","menu.kopcode.com.br",Origin,"bad","token") && PhysicalPrinter.IsAllowed("Epson TM-T20","EPSON TM-T20","USB001") && PhysicalPrinter.IsAllowed("Kitchen","Generic / Text Only","IP_192.168.0.20") && !PhysicalPrinter.IsAllowed("Microsoft Print to PDF","Microsoft Print To PDF","PORTPROMPT:") && !PhysicalPrinter.IsAllowed("Renamed","Generic","FILE:") && !PhysicalPrinter.IsAllowed("Office","Microsoft XPS Document Writer","XPSPort:") ? 0:1);
   }
   bool first; using(var mutex=new Mutex(true,"Local\\MenuKopcodePrinter",out first)){
    if(!first){MessageBox.Show("O conector já está aberto.");return;}
    Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
    Directory.CreateDirectory(Dir);
    Application.Run(new PrinterForm());
   }
  }
  public static bool IsAuthorized(string method,string path,string host,string origin,string supplied,string token) {
   return (method=="POST"&&path=="/v2/print"||method=="GET"&&path=="/v2/status") && host=="menu.kopcode.com.br" && origin==Origin && supplied==token && token.Length>0;
  }
  public static string MakeToken(){
   byte[] bytes=new byte[24];using(var rng=RandomNumberGenerator.Create())rng.GetBytes(bytes);
   return BitConverter.ToString(bytes).Replace("-","").ToLowerInvariant();
  }
 }
 static class PhysicalPrinter {
  [StructLayout(LayoutKind.Sequential)] struct Info2 {
   public IntPtr ServerName,PrinterName,ShareName,PortName,DriverName,Comment,Location,DevMode,SepFile,PrintProcessor,Datatype,Parameters,SecurityDescriptor;
   public uint Attributes,Priority,DefaultPriority,StartTime,UntilTime,Status,Jobs,AveragePPM;
  }
  [DllImport("winspool.drv",EntryPoint="OpenPrinterW",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool OpenPrinter(string name,out IntPtr handle,IntPtr defaults);
  [DllImport("winspool.drv",EntryPoint="GetPrinterW",SetLastError=true)] static extern bool GetPrinter(IntPtr handle,uint level,IntPtr buffer,uint size,out uint needed);
  [DllImport("winspool.drv",SetLastError=true)] static extern bool ClosePrinter(IntPtr handle);
  public static bool IsAllowed(string name,string driver,string port){
   if(String.IsNullOrWhiteSpace(port))return false;
   string identity=(name+" "+driver).ToLowerInvariant();
   if(Regex.IsMatch(identity,@"(?:\bpdf\b|print to file|xps document|onenote|one note|microsoft fax|\bfax\b|document writer|image writer|virtual printer|print to image|cutepdf|pdfcreator|pdf24|dopdf|adobe pdf|snagit|send to|microsoft shared fax)"))return false;
   foreach(string p in port.Split(',')){
    string value=p.Trim().ToUpperInvariant();
    if(value==""||Regex.IsMatch(value,@"^(?:FILE|PORTPROMPT|NUL|XPSPORT|SHRFAX|PROMPT|PDF|ONENOTE)(?:[:\d]|$)")||value.Contains(".PDF"))return false;
   }
   return true;
  }
  public static bool Check(string name){
   if(String.IsNullOrWhiteSpace(name))return false;
   IntPtr handle,buffer=IntPtr.Zero;
   if(!OpenPrinter(name,out handle,IntPtr.Zero))return false;
   try{
    uint size;GetPrinter(handle,2,IntPtr.Zero,0,out size);
    if(size==0||size>1048576)return false;
    buffer=Marshal.AllocHGlobal((int)size);
    if(!GetPrinter(handle,2,buffer,size,out size))return false;
    Info2 info=(Info2)Marshal.PtrToStructure(buffer,typeof(Info2));
    return IsAllowed(name,Marshal.PtrToStringUni(info.DriverName),Marshal.PtrToStringUni(info.PortName));
   }catch{return false;}finally{if(buffer!=IntPtr.Zero)Marshal.FreeHGlobal(buffer);ClosePrinter(handle);}
  }
 }
 sealed class PrinterForm:Form {
  readonly ComboBox printers=new ComboBox();readonly TextBox tokenBox=new TextBox();
  readonly Button start=new Button(),copy=new Button(),stop=new Button();
  readonly Label status=new Label();readonly CheckBox startup=new CheckBox();
  readonly string config=Path.Combine(Program.Dir,"printer.txt"), tokenPath=Path.Combine(Program.Dir,"pairing.txt");
  readonly string token;
  PrintServer server;
  public PrinterForm(){
   Text="Menu Kopcode | Conector de impressão v2";Size=new Size(570,390);MinimumSize=new Size(540,380);StartPosition=FormStartPosition.CenterScreen;
   var layout=new TableLayoutPanel{Dock=DockStyle.Fill,Padding=new Padding(18),ColumnCount=1,RowCount=9,AutoScroll=true};
   layout.Controls.Add(new Label{Text="Impressão automática do Menu Kopcode",Font=new Font("Segoe UI",15,FontStyle.Bold),AutoSize=true});
   layout.Controls.Add(new Label{Text="1. Escolha a impressora instalada no Windows.",AutoSize=true});
   printers.DropDownStyle=ComboBoxStyle.DropDownList;printers.Dock=DockStyle.Top;
   foreach(string name in PrinterSettings.InstalledPrinters)if(PhysicalPrinter.Check(name))printers.Items.Add(name);
   string saved=File.Exists(config)?File.ReadAllText(config):"";
   if(printers.Items.Contains(saved))printers.SelectedItem=saved;

   layout.Controls.Add(printers);
   layout.Controls.Add(new Label{Text="2. Inicie o conector. Copie o código e cole no painel Pedidos.",AutoSize=true});
   token=File.Exists(tokenPath)?File.ReadAllText(tokenPath).Trim():Program.MakeToken();
   if(!Regex.IsMatch(token,"^[0-9a-f]{48}$"))throw new InvalidDataException("Código de pareamento inválido.");
   File.WriteAllText(tokenPath,token);tokenBox.Text=token;tokenBox.ReadOnly=true;tokenBox.Dock=DockStyle.Top;layout.Controls.Add(tokenBox);
   var actions=new FlowLayoutPanel{Dock=DockStyle.Top,AutoSize=true};
   start.Text="Iniciar / salvar";start.AutoSize=true;copy.Text="Copiar código";copy.AutoSize=true;stop.Text="Parar";stop.AutoSize=true;
   actions.Controls.Add(start);actions.Controls.Add(copy);actions.Controls.Add(stop);layout.Controls.Add(actions);
   startup.Text="Iniciar automaticamente com o Windows";startup.AutoSize=true;
   using(var run=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))startup.Checked=run!=null&&run.GetValue("MenuKopcodePrinter")!=null;
   layout.Controls.Add(startup);
   status.Text=printers.Items.Count==0?"Nenhuma impressora física disponível. Instale o driver e reabra o programa. PDF e XPS estão bloqueados.":"Escolha a impressora física e clique em Iniciar / salvar.";status.AutoSize=true;status.MaximumSize=new Size(500,0);layout.Controls.Add(status);
   layout.Controls.Add(new Label{Text="3. No Chrome ou Edge, abra Pedidos > Configurar impressão. Autorize a conexão local uma única vez. Mantenha o painel aberto.",AutoSize=true,MaximumSize=new Size(500,0)});
   Controls.Add(layout);
   start.Click+=(s,e)=>StartServer();stop.Click+=(s,e)=>StopServer();copy.Click+=(s,e)=>{Clipboard.SetText(token);status.Text="Código copiado.";};
   startup.CheckedChanged+=(s,e)=>{try{using(var run=Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run")){if(startup.Checked)run.SetValue("MenuKopcodePrinter","\""+Application.ExecutablePath+"\"");else run.DeleteValue("MenuKopcodePrinter",false);}}catch{MessageBox.Show("Não foi possível configurar a inicialização.");}};
   FormClosing+=(s,e)=>StopServer();
   if(printers.Items.Contains(saved))Shown+=(s,e)=>StartServer();
  }
  void StartServer(){
   if(printers.SelectedItem==null){status.Text="Instale uma impressora no Windows e reabra o conector.";return;}
   StopServer();
   try{
    var name=printers.SelectedItem.ToString();if(!PhysicalPrinter.Check(name))throw new InvalidOperationException("Selecione uma impressora física. Impressoras virtuais são bloqueadas.");server=new PrintServer(token,name,Notify);server.Start();File.WriteAllText(config,name);
    status.Text="Conectado: "+name+". Aguardando pedidos.";printers.Enabled=false;start.Enabled=false;
   }catch(Exception ex){status.Text="Falha ao iniciar: "+ex.Message;StopServer();}
  }
  void Notify(string s){if(IsHandleCreated&&!IsDisposed)try{BeginInvoke((Action)(()=>status.Text=s));}catch{}}
  void StopServer(){if(server!=null){server.Stop();server=null;}printers.Enabled=true;start.Enabled=true;}
 }
 sealed class PrintServer {
  readonly string token,printer,history=Path.Combine(Program.Dir,"printed.log");readonly Action<string> notify;
  readonly HashSet<string> completed=new HashSet<string>(StringComparer.Ordinal);TcpListener listener;volatile bool active;
  public PrintServer(string token,string printer,Action<string> notify){this.token=token;this.printer=printer;this.notify=notify;if(File.Exists(history))foreach(string line in File.ReadAllLines(history))completed.Add(line);}
  public void Start(){listener=new TcpListener(IPAddress.Loopback,Program.Port);listener.Start();active=true;var thread=new Thread(Loop);thread.IsBackground=true;thread.Start();}
  public void Stop(){active=false;if(listener!=null)listener.Stop();}
  void Loop(){while(active){try{using(var client=listener.AcceptTcpClient()){client.ReceiveTimeout=5000;client.SendTimeout=5000;Handle(client.GetStream());}}catch{if(!active)return;}}}
  static string Line(Stream stream,int max){
   var data=new List<byte>();while(data.Count<max){int b=stream.ReadByte();if(b<0)throw new EndOfStreamException();if(b==10)return Encoding.ASCII.GetString(data.ToArray()).TrimEnd('\r');data.Add((byte)b);}throw new InvalidDataException();
  }
  void Reply(Stream s,int code,string body,bool cors){
   byte[] bytes=Encoding.UTF8.GetBytes(body);
   string headers="HTTP/1.1 "+code+" "+(code==200?"OK":code==204?"No Content":"Error")+"\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: "+bytes.Length+"\r\n";
   if(cors)headers+="Access-Control-Allow-Origin: "+Program.Origin+"\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: content-type,x-menu-token,x-menu-job\r\nAccess-Control-Allow-Private-Network: true\r\nVary: Origin\r\n";
   byte[] head=Encoding.ASCII.GetBytes(headers+"\r\n");s.Write(head,0,head.Length);s.Write(bytes,0,bytes.Length);
  }
  void Handle(Stream s){
   var first=Line(s,2048).Split(' ');if(first.Length<3)return;
   var headers=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);int count=0;
   while(true){string line=Line(s,4096);if(line.Length==0)break;if(++count>40)throw new InvalidDataException();int at=line.IndexOf(':');if(at<=0)throw new InvalidDataException();string key=line.Substring(0,at);if(headers.ContainsKey(key))throw new InvalidDataException();headers.Add(key,line.Substring(at+1).Trim());}
   Func<string,string> get=k=>headers.ContainsKey(k)?headers[k]:"";
   bool origin=get("Origin")==Program.Origin&&get("Host")=="127.0.0.1:"+Program.Port;
   if(!origin){Reply(s,403,"",false);return;}
   if(first[0]=="OPTIONS"){Reply(s,204,"",true);return;}
   if(!Program.IsAuthorized(first[0],first[1],"menu.kopcode.com.br",get("Origin"),get("X-Menu-Token"),token)){Reply(s,401,"Código inválido",true);return;}
   if(!PhysicalPrinter.Check(printer)){Reply(s,409,"Impressora física indisponível",true);return;}
   if(first[0]=="GET"){Reply(s,200,"MENU-KOPCODE-PRINTER-V2",true);return;}
   string job=get("X-Menu-Job");Guid id;if(!Guid.TryParse(job,out id)){Reply(s,400,"Pedido inválido",true);return;}
   job=id.ToString();
   if(completed.Contains(job)){Reply(s,200,"Já enviado",true);return;}
   int size;if(get("Transfer-Encoding")!=""||!int.TryParse(get("Content-Length"),out size)||size<=0||size>64000){Reply(s,400,"Comanda inválida",true);return;}
   byte[] data=new byte[size];int got=0;while(got<size){int n=s.Read(data,got,size-got);if(n<=0)throw new EndOfStreamException();got+=n;}
   string text=Encoding.UTF8.GetString(data);
   try{
    Print(text,job);File.AppendAllText(history,job+Environment.NewLine);completed.Add(job);
    notify("Última comanda enviada: "+DateTime.Now.ToString("HH:mm:ss"));Reply(s,200,"Enviado para impressora",true);
   }catch(Exception ex){notify("Erro de impressão: "+ex.Message);Reply(s,500,"Falha ao enviar",true);}
  }
  void Print(string text,string job){
   // Print only plain text, using Windows' installed printer driver and spooler.
   text=Regex.Replace(text,@"[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]","");
   using(var doc=new PrintDocument()){
    if(!PhysicalPrinter.Check(printer))throw new InvalidOperationException("Impressora física indisponível");
    doc.PrinterSettings.PrinterName=printer;if(!doc.PrinterSettings.IsValid)throw new InvalidOperationException("Impressora indisponível");
    doc.DocumentName="Menu Kopcode "+job.Substring(0,8);doc.PrintController=new StandardPrintController();
    doc.DefaultPageSettings.Margins=new Margins(10,10,10,10);
    int offset=0;
    doc.PrintPage+=(sender,e)=>{
     using(var font=new Font("Consolas",9,FontStyle.Regular)){
      int chars,lines;var rest=text.Substring(offset);
      e.Graphics.MeasureString(rest,font,e.MarginBounds.Size,StringFormat.GenericTypographic,out chars,out lines);
      if(chars<=0)throw new InvalidOperationException("Papel da impressora inválido.");
      e.Graphics.DrawString(rest.Substring(0,chars),font,Brushes.Black,e.MarginBounds,StringFormat.GenericTypographic);
      offset+=chars;e.HasMorePages=offset<text.Length;
     }
    };
    doc.Print();
   }
  }
 }
}